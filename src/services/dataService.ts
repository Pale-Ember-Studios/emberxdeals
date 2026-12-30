import { PostgrestClient } from '@supabase/postgrest-js';
import type {
  AvailabilityStatus,
  GameDeal,
  HandheldCompatibility,
  PricePoint,
} from '../types/deals';
import { slugify } from '../utils/text';

interface RawGameRow {
  title: string;
  cover_url: string | null;
  publisher: string | null;
  release_date: string | null;
}

interface RawPriceHistoryRow {
  id: string;
  base_price: number | string;
  sale_price: number | string;
  game_pass_price?: number | string | null;
  recorded_at: string;
}

export interface RawListingRow {
  id: string;
  store_product_id: string;
  is_game_pass: boolean;
  requires_game_pass_for_deal?: boolean | null;
  availability_status?: string | null;
  handheld_compatibility?: string | null;
  base_price: number | string;
  current_price: number | string;
  lowest_price: number | string;
  game_pass_price?: number | string | null;
  lowest_game_pass_price?: number | string | null;
  discount_percent: number | null;
  deal_ends_at: string | null;
  game_pass_deal_ends_at?: string | null;
  updated_at: string;
  games: RawGameRow | RawGameRow[] | null;
}

const SUPABASE_PAGE_SIZE = 1000;
let cachedClient: PostgrestClient | null = null;
const priceHistoryCache = new Map<string, PricePoint[]>();

function isConfiguredEnvValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.includes('TU-PROYECTO') ||
    trimmed.includes('TU_SUPABASE') ||
    trimmed.includes('YOUR_SUPABASE')
  ) {
    return false;
  }
  return true;
}

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return isConfiguredEnvValue(url) && isConfiguredEnvValue(anonKey);
}

function normalizeSupabaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

/**
 * La web solo lee tablas, así que usa el cliente REST de Supabase y no el SDK completo, que
 * además trae sesiones, archivos y tiempo real.
 */
function getSupabaseClient(): PostgrestClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY.trim();
    cachedClient = new PostgrestClient(
      `${normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL)}/rest/v1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } }
    );
  }
  return cachedClient;
}

type SchemaSelectLevel = 'full_handheld' | 'full' | 'flag_only' | 'legacy';

function buildSelectClause(level: SchemaSelectLevel): string {
  const extraCols =
    level === 'full_handheld'
      ? `
    requires_game_pass_for_deal,
    availability_status,
    handheld_compatibility,
    game_pass_price,
    lowest_game_pass_price,
    game_pass_deal_ends_at,`
      : level === 'full'
        ? `
    requires_game_pass_for_deal,
    availability_status,
    game_pass_price,
    lowest_game_pass_price,
    game_pass_deal_ends_at,`
        : level === 'flag_only'
          ? `
    requires_game_pass_for_deal,`
          : '';

  return `
    id,
    store_product_id,
    is_game_pass,${extraCols}
    base_price,
    current_price,
    lowest_price,
    discount_percent,
    deal_ends_at,
    updated_at,
    games!inner (
      title,
      cover_url,
      publisher,
      release_date
    )
  `;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const pgErr = err as { code?: string; message?: string; details?: string };
  const combined = `${pgErr.code ?? ''} ${pgErr.message ?? ''} ${pgErr.details ?? ''}`;
  return /42703|PGRST204|column .* does not exist/i.test(combined);
}

function normalizeAvailabilityStatus(
  rawStatus: string | null | undefined,
  basePrice: number,
  currentPrice: number
): AvailabilityStatus {
  if (
    rawStatus === 'available' ||
    rawStatus === 'free' ||
    rawStatus === 'coming_soon' ||
    rawStatus === 'bundle_only'
  ) {
    return rawStatus;
  }
  return basePrice === 0 && currentPrice === 0 ? 'free' : 'available';
}

function normalizeHandheldCompatibility(
  rawValue: string | null | undefined
): HandheldCompatibility {
  if (
    rawValue === 'verified' ||
    rawValue === 'playable' ||
    rawValue === 'unsupported' ||
    rawValue === 'unknown'
  ) {
    return rawValue;
  }
  return 'unknown';
}

function parseNullableNumber(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

function hasEnded(dateStr: string | null | undefined, nowMs: number): boolean {
  if (!dateStr) return false;
  const endMs = Date.parse(dateStr);
  return !Number.isNaN(endMs) && endMs <= nowMs;
}

/**
 * Convierte una fila de Supabase en un juego del catálogo. Una oferta cuya fecha de fin ya
 * pasó no se muestra como vigente aunque el sync todavía no haya registrado el precio nuevo.
 */
export function mapRowToDeal(
  row: RawListingRow,
  nowMs: number = Date.now()
): GameDeal | null {
  const game = Array.isArray(row.games) ? row.games[0] : row.games;
  if (!game) return null;

  const basePrice = Number(row.base_price ?? 0);
  const recordedPrice = Number(row.current_price ?? 0);
  const lowestPrice = Number(row.lowest_price ?? recordedPrice);
  const availabilityStatus = normalizeAvailabilityStatus(
    row.availability_status,
    basePrice,
    recordedPrice
  );
  const handheldCompatibility = normalizeHandheldCompatibility(
    row.handheld_compatibility
  );
  const isFree = availabilityStatus === 'free';
  const isAvailable = availabilityStatus === 'available';

  const isPublicDealExpired =
    isAvailable &&
    recordedPrice < basePrice &&
    hasEnded(row.deal_ends_at, nowMs);
  const currentPrice = isPublicDealExpired ? basePrice : recordedPrice;

  const isGamePassDealExpired = hasEnded(row.game_pass_deal_ends_at, nowMs);
  const recordedGamePassPrice = parseNullableNumber(row.game_pass_price);
  const rawGamePassPrice = isGamePassDealExpired ? null : recordedGamePassPrice;
  const rawLowestGamePassPrice = parseNullableNumber(row.lowest_game_pass_price);

  const hasExclusiveGamePassDeal = Boolean(
    isAvailable &&
      rawGamePassPrice !== null &&
      rawGamePassPrice > 0 &&
      (currentPrice === 0 || rawGamePassPrice < currentPrice - 0.01)
  );
  const gamePassPrice = hasExclusiveGamePassDeal ? rawGamePassPrice : null;

  const publicDiscount = !isAvailable || isPublicDealExpired
    ? 0
    : typeof row.discount_percent === 'number'
      ? row.discount_percent
      : basePrice > 0 && currentPrice < basePrice
        ? Math.round(((basePrice - currentPrice) / basePrice) * 100)
        : 0;

  const gamePassDiscountPercent =
    hasExclusiveGamePassDeal && basePrice > 0 && gamePassPrice !== null
      ? Math.max(
          0,
          Math.min(100, Math.round(((basePrice - gamePassPrice) / basePrice) * 100))
        )
      : 0;

  const bestDiscountPercent = Math.max(publicDiscount, gamePassDiscountPercent);

  const isHistoricalLow =
    isAvailable && publicDiscount > 0 && currentPrice <= lowestPrice + 0.01;

  const isGamePassHistoricalLow = Boolean(
    hasExclusiveGamePassDeal &&
      gamePassPrice !== null &&
      rawLowestGamePassPrice !== null &&
      gamePassPrice <= rawLowestGamePassPrice + 0.01
  );

  const storeSlug = slugify(game.title) || row.store_product_id.toLowerCase();

  const initialPoint: PricePoint = {
    id: `${row.id}-current`,
    basePrice,
    salePrice: recordedPrice,
    gamePassPrice: recordedGamePassPrice,
    recordedAt: row.updated_at || new Date().toISOString(),
  };

  return {
    listingId: row.id,
    title: game.title,
    coverUrl: game.cover_url,
    publisher: game.publisher || 'Editor no especificado',
    releaseDate: game.release_date,
    storeProductId: row.store_product_id,
    currency: 'MXN',
    isGamePass: Boolean(row.is_game_pass),
    availabilityStatus,
    handheldCompatibility,
    isFree,
    requiresGamePassForDeal: Boolean(
      hasExclusiveGamePassDeal ||
        (row.requires_game_pass_for_deal &&
          !isGamePassDealExpired &&
          bestDiscountPercent > 0)
    ),
    hasExclusiveGamePassDeal,
    basePrice,
    currentPrice,
    lowestPrice,
    discountPercent: publicDiscount,
    gamePassPrice,
    lowestGamePassPrice: rawLowestGamePassPrice,
    gamePassDiscountPercent,
    bestDiscountPercent,
    isHistoricalLow,
    isGamePassHistoricalLow,
    dealEndsAt: isPublicDealExpired ? null : row.deal_ends_at,
    gamePassDealEndsAt: isGamePassDealExpired
      ? null
      : (row.game_pass_deal_ends_at ?? null),
    expiredDealEndedAt: isPublicDealExpired ? row.deal_ends_at : null,
    storeUrl: `https://www.xbox.com/es-MX/games/store/${storeSlug}/${row.store_product_id}`,
    updatedAt: row.updated_at,
    priceHistory: [initialPoint],
    priceHistoryLoaded: false,
  };
}

async function fetchListingsPage(
  supabase: PostgrestClient,
  level: SchemaSelectLevel,
  page: number
): Promise<{ rows: RawListingRow[]; total: number | null }> {
  const from = page * SUPABASE_PAGE_SIZE;
  const { data, error, count } = await supabase
    .from('store_listings')
    .select(buildSelectClause(level), { count: 'exact' })
    .eq('platform', 'xbox')
    .eq('market', 'MX')
    .eq('is_play_anywhere', true)
    // Orden fijo: si el sync cambia un precio entre páginas, no se repite ni se omite un juego
    .order('id')
    .range(from, from + SUPABASE_PAGE_SIZE - 1);

  if (error) throw error;
  return { rows: (data ?? []) as unknown as RawListingRow[], total: count };
}

/** Primera página, con el conjunto de columnas más completo que tenga la base de datos. */
async function fetchFirstPage(supabase: PostgrestClient) {
  const levels: SchemaSelectLevel[] = [
    'full_handheld',
    'full',
    'flag_only',
    'legacy',
  ];
  for (const level of levels) {
    try {
      return { level, ...(await fetchListingsPage(supabase, level, 0)) };
    } catch (error) {
      if (level === 'legacy' || !isMissingColumnError(error)) throw error;
    }
  }
  throw new Error('No se pudo leer el catálogo.');
}

/**
 * Descarga el catálogo completo. Lanza un error si no se pudo obtener: nunca devuelve datos
 * parciales ni de ejemplo, para no mostrar precios que no son reales.
 */
export async function fetchDeals(): Promise<GameDeal[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Faltan las variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.'
    );
  }

  const first = await fetchFirstPage(supabase);
  const pages = [first.rows];
  if (first.total !== null) {
    const pageCount = Math.ceil(first.total / SUPABASE_PAGE_SIZE);
    const otherPages = await Promise.all(
      Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
        fetchListingsPage(supabase, first.level, index + 1)
      )
    );
    pages.push(...otherPages.map((page) => page.rows));
  } else {
    // Sin el total no se sabe cuántas páginas pedir: se leen una por una hasta la última
    while (pages[pages.length - 1].length === SUPABASE_PAGE_SIZE) {
      const next = await fetchListingsPage(
        supabase,
        first.level,
        pages.length
      );
      pages.push(next.rows);
    }
  }
  const allRows = pages.flat();

  const nowMs = Date.now();
  const deals = allRows
    .map((row) => mapRowToDeal(row, nowMs))
    .filter((item): item is GameDeal => item !== null);

  if (deals.length === 0) {
    throw new Error(
      'Supabase no devolvió juegos. Ejecuta el workflow de GitHub Actions para sincronizar.'
    );
  }
  return deals;
}

/**
 * Carga el historial de precios bajo demanda al abrir un juego (con caché en sesión).
 */
export async function fetchPriceHistoryForListing(
  deal: GameDeal
): Promise<PricePoint[]> {
  if (deal.priceHistoryLoaded) {
    return deal.priceHistory;
  }

  const cached = priceHistoryCache.get(deal.listingId);
  if (cached) {
    return cached;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return deal.priceHistory;
  }

  try {
    let rows: RawPriceHistoryRow[] = [];
    const primaryRes = await supabase
      .from('price_history')
      .select('id, base_price, sale_price, game_pass_price, recorded_at')
      .eq('listing_id', deal.listingId)
      .order('recorded_at', { ascending: true })
      .limit(180);

    if (primaryRes.error && isMissingColumnError(primaryRes.error)) {
      const fallbackRes = await supabase
        .from('price_history')
        .select('id, base_price, sale_price, recorded_at')
        .eq('listing_id', deal.listingId)
        .order('recorded_at', { ascending: true })
        .limit(180);

      if (fallbackRes.error) {
        throw fallbackRes.error;
      }
      rows = (fallbackRes.data ?? []) as unknown as RawPriceHistoryRow[];
    } else if (primaryRes.error) {
      throw primaryRes.error;
    } else {
      rows = (primaryRes.data ?? []) as unknown as RawPriceHistoryRow[];
    }
    const mapped: PricePoint[] = rows.map((point) => ({
      id: point.id,
      basePrice: Number(point.base_price ?? deal.basePrice),
      salePrice: Number(point.sale_price ?? deal.currentPrice),
      gamePassPrice: parseNullableNumber(point.game_pass_price),
      recordedAt: point.recorded_at,
    }));

    const result = mapped.length > 0 ? mapped : deal.priceHistory;
    priceHistoryCache.set(deal.listingId, result);
    return result;
  } catch (err) {
    console.error('[EmberXDeals] Error al cargar price_history bajo demanda:', err);
    return deal.priceHistory;
  }
}

const mxnFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMxn(amount: number): string {
  return `${mxnFormatter.format(amount)} MXN`;
}

export function formatMxnCompact(amount: number): string {
  return mxnFormatter.format(amount);
}

export function formatSpanishDate(dateStr: string | null): string {
  if (!dateStr) return 'Fecha no disponible';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatShortChartDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

// El sync corre a diario, pero GitHub puede retrasarlo más de un día completo
const STALE_PRICE_MS = 48 * 60 * 60 * 1000;

export function isStalePrice(
  updatedAt: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!updatedAt) return false;
  return nowMs - Date.parse(updatedAt) > STALE_PRICE_MS;
}

/** Tiempo transcurrido en español: "hace 5 horas", "hace 3 días". */
export function formatTimeAgo(
  dateStr: string,
  nowMs: number = Date.now()
): string {
  const minutes = Math.floor((nowMs - Date.parse(dateStr)) / 60_000);
  if (Number.isNaN(minutes)) return 'en fecha desconocida';
  const formatter = new Intl.RelativeTimeFormat('es-MX');
  if (minutes < 60) return formatter.format(-Math.max(1, minutes), 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return formatter.format(-hours, 'hour');
  return formatter.format(-Math.floor(hours / 24), 'day');
}
