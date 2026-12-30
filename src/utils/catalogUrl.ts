import type { FilterState } from '../types/deals';
import { sanitizeProductId } from './productId';

export const INITIAL_FILTERS: FilterState = {
  searchQuery: '',
  onlyOnSale: false,
  onlyGamePassDeals: false,
  onlyHistoricalLow: false,
  onlyGamePass: false,
  availabilityFilter: 'all',
  maxPriceMxn: null,
  handheldFilter: 'all',
  curationFilter: 'all',
  hidePartialPlayAnywhere: false,
  selectedListId: null,
  hideOwned: false,
  sortBy: 'discount_desc',
};

/** Las listas personales dependen de la cuenta de cada quien: nunca van en el enlace. */
type SharedFilters = Omit<FilterState, 'selectedListId' | 'hideOwned'>;

const GAME_PARAM = 'juego';
const QUERY_PARAM = 'q';
const PRICE_PARAM = 'precio';
const MAX_QUERY_LENGTH = 100;
const MAX_PRICE_MXN = 99999;

const FLAG_PARAMS = {
  onlyOnSale: 'oferta',
  onlyGamePassDeals: 'oferta-gp',
  onlyHistoricalLow: 'minimo',
  onlyGamePass: 'gamepass',
  hidePartialPlayAnywhere: 'sin-parciales',
} as const;

const CHOICE_PARAMS: {
  [K in 'availabilityFilter' | 'handheldFilter' | 'curationFilter' | 'sortBy']: {
    param: string;
    values: Record<Exclude<FilterState[K], 'all' | 'discount_desc'>, string>;
  };
} = {
  availabilityFilter: {
    param: 'disponibilidad',
    values: {
      available: 'compra',
      free: 'gratis',
      coming_soon: 'proximamente',
      bundle_only: 'paquete',
    },
  },
  handheldFilter: {
    param: 'portatil',
    values: {
      playable_any: 'jugables',
      verified: 'optimizado',
      playable: 'compatible',
      unsupported: 'no-compatible',
      unknown: 'no-probado',
    },
  },
  curationFilter: {
    param: 'pa',
    values: {
      verified: 'verificado',
      partial: 'parcial',
      only_cross_buy: 'cross-buy',
      only_cross_save: 'cross-save',
      no_shared_achievements: 'sin-logros',
      unverified: 'sin-comprobar',
    },
  },
  sortBy: {
    param: 'orden',
    values: { price_asc: 'precio', title_asc: 'titulo' },
  },
};

const FLAG_KEYS = Object.keys(FLAG_PARAMS) as Array<keyof typeof FLAG_PARAMS>;
const CHOICE_KEYS = Object.keys(CHOICE_PARAMS) as Array<
  keyof typeof CHOICE_PARAMS
>;

/**
 * Parámetros de la dirección para unos filtros y, si hay, el juego abierto. Parte de los
 * actuales para no borrar los ajenos (por ejemplo, los de una campaña).
 */
export function buildCatalogSearch(
  filters: SharedFilters,
  openProductId: string | null = null,
  currentSearch = ''
): string {
  const params = new URLSearchParams(currentSearch);
  const set = (name: string, value: string | null) => {
    if (value === null) params.delete(name);
    else params.set(name, value);
  };

  set(
    QUERY_PARAM,
    filters.searchQuery.trim().slice(0, MAX_QUERY_LENGTH) || null
  );
  for (const key of FLAG_KEYS) {
    set(FLAG_PARAMS[key], filters[key] ? '1' : null);
  }
  for (const key of CHOICE_KEYS) {
    const { param, values } = CHOICE_PARAMS[key];
    set(param, (values as Record<string, string>)[filters[key]] ?? null);
  }
  set(
    PRICE_PARAM,
    filters.maxPriceMxn === null ? null : String(filters.maxPriceMxn)
  );
  set(GAME_PARAM, openProductId);

  const search = params.toString();
  return search ? `?${search}` : '';
}

/** Filtros que trae un enlace. Lo que no se reconoce se ignora. */
export function readCatalogFilters(search: string): SharedFilters {
  const params = new URLSearchParams(search);
  const { selectedListId, hideOwned, ...filters } = INITIAL_FILTERS;

  filters.searchQuery = (params.get(QUERY_PARAM) ?? '').slice(
    0,
    MAX_QUERY_LENGTH
  );
  for (const key of FLAG_KEYS) {
    filters[key] = params.get(FLAG_PARAMS[key]) === '1';
  }
  for (const key of CHOICE_KEYS) {
    const { param, values } = CHOICE_PARAMS[key];
    const match = Object.entries(values).find(
      ([, label]) => label === params.get(param)
    );
    if (match) Object.assign(filters, { [key]: match[0] });
  }
  const price = params.get(PRICE_PARAM);
  if (price !== null && /^\d{1,5}$/.test(price)) {
    filters.maxPriceMxn = Math.min(MAX_PRICE_MXN, Number(price));
  }
  return filters;
}

export function readOpenProductId(search: string): string | null {
  const raw = new URLSearchParams(search).get(GAME_PARAM);
  return raw ? sanitizeProductId(raw) : null;
}

/** Hay algo que valga la pena compartir además del catálogo completo. */
export function hasShareableFilters(filters: FilterState): boolean {
  return (
    buildCatalogSearch({ ...filters, sortBy: INITIAL_FILTERS.sortBy }) !== ''
  );
}
