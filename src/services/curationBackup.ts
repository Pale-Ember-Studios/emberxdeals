/**
 * Lectura y escritura de listas de curación (carga masiva y respaldos).
 * Sin dependencias de Firebase para poder probarse de forma aislada.
 */
import {
  CURATION_PRESETS,
  deriveCurationStatus,
  type CatalogCuration,
  type CurationFlags,
  type CurationPresetId,
} from '../types/curation';
import type { GameDeal } from '../types/deals';
import { sanitizeProductId } from '../utils/productId';

export type BulkActionMode = CurationPresetId | 'reset_unverified';

/** `null` significa restablecer a «Sin comprobar». */
export type BulkOutcome = CurationFlags | null;

interface BulkRowBase {
  lineNumber: number;
  rawInput: string;
}

export interface BulkPreviewMatch extends BulkRowBase {
  productId: string;
  title: string;
  /** `backup_only`: fila de un respaldo cuyo juego no está en el catálogo visible. */
  matchKind: 'exact_id' | 'exact_title' | 'partial_title' | 'backup_only';
  outcome: BulkOutcome;
  note: string;
}

export interface BulkPreviewAmbiguous extends BulkRowBase {
  candidates: GameDeal[];
  outcome: BulkOutcome;
  note: string;
}

export interface BulkPreviewUnmatched extends BulkRowBase {
  reason?: string;
}

export interface BulkParseResult {
  /** `backup`: respaldo propio en CSV o JSON; `list`: lista escrita a mano. */
  source: 'backup' | 'list';
  matched: BulkPreviewMatch[];
  ambiguous: BulkPreviewAmbiguous[];
  unmatched: BulkPreviewUnmatched[];
}

export function outcomeForAction(action: BulkActionMode): BulkOutcome {
  return action === 'reset_unverified' ? null : CURATION_PRESETS[action].flags;
}

export function normalizeMatchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ACTION_TOKENS: Record<BulkActionMode, string[]> = {
  excluded: [
    'excluded',
    'descartado',
    'descartar',
    'falso',
    'false',
    'none',
    'ninguno',
    'no',
  ],
  verified: ['verified', 'verificado', 'full', 'completo', 'si', 'yes', 'true'],
  only_cross_buy: [
    'only cross buy',
    'solo cross buy',
    'only crossbuy',
    'solo crossbuy',
    'cross buy',
    'crossbuy',
  ],
  only_cross_save: [
    'only cross save',
    'solo cross save',
    'only crosssave',
    'solo crosssave',
    'cross save',
    'crosssave',
  ],
  no_shared_achievements: [
    'no shared achievements',
    'sin logros',
    'sin logros compartidos',
    'no achievements',
  ],
  reset_unverified: ['unverified', 'sin comprobar', 'reset', 'restablecer'],
};

function parseActionToken(rawToken: string): BulkActionMode | null {
  const token = normalizeMatchKey(rawToken);
  if (!token) return null;
  for (const action of Object.keys(ACTION_TOKENS) as BulkActionMode[]) {
    if (ACTION_TOKENS[action].includes(token)) return action;
  }
  return null;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

interface CsvRow {
  lineNumber: number;
  raw: string;
  cells: string[];
}

/** Lee CSV completo: respeta comillas, separadores y saltos de línea dentro de un campo. */
function parseCsv(text: string, delimiter: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let current = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let rowStart = 0;

  const endRow = (end: number) => {
    cells.push(current.trim());
    current = '';
    if (cells.some((cell) => cell !== '')) {
      rows.push({
        lineNumber: rowLine,
        raw: text.slice(rowStart, end).trim(),
        cells,
      });
    }
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') line++;

    if (inQuotes) {
      if (ch !== '"') {
        current += ch;
      } else if (text[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = false;
      }
    } else if (ch === '"' && current.trim() === '') {
      current = '';
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else if (ch === '\n') {
      endRow(i);
      rowStart = i + 1;
      rowLine = line;
    } else {
      current += ch;
    }
  }
  endRow(text.length);
  return rows;
}

function splitLine(line: string, delimiter: string): string[] {
  return parseCsv(line, delimiter)[0]?.cells ?? [];
}

function escapeCsvField(value: string): string {
  if (/[",;\t\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

const BACKUP_COLUMNS = [
  'productId',
  'title',
  'status',
  'crossBuy',
  'crossSave',
  'sharedAchievements',
  'note',
  'updatedAt',
] as const;

type BackupColumn = (typeof BACKUP_COLUMNS)[number];

export function buildCurationsCsv(curations: CatalogCuration[]): string {
  const rows = curations.map((c) =>
    [
      escapeCsvField(c.productId),
      escapeCsvField(c.titleSnapshot),
      escapeCsvField(c.status),
      String(c.crossBuy),
      String(c.crossSave),
      String(c.sharedAchievements),
      escapeCsvField(c.note),
      new Date(c.updatedAtMs).toISOString(),
    ].join(',')
  );
  return [BACKUP_COLUMNS.join(','), ...rows].join('\n');
}

// ---------------------------------------------------------------------------
// Respaldos propios (CSV o JSON exportados desde el panel)
// ---------------------------------------------------------------------------

interface BackupRow {
  lineNumber: number;
  raw: string;
  values: Partial<Record<BackupColumn, unknown>>;
}

/** Excel en español guarda los booleanos como VERDADERO / FALSO. */
function parseBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return null;
  const token = value.trim().toLowerCase();
  if (token === 'true' || token === 'verdadero' || token === '1') return true;
  if (token === 'false' || token === 'falso' || token === '0') return false;
  return null;
}

function isBackupStatus(value: unknown): boolean {
  return value === 'verified' || value === 'partial' || value === 'excluded';
}

function mapHeader(cells: string[]): Map<BackupColumn, number> {
  const columns = new Map<BackupColumn, number>();
  cells.forEach((cell, index) => {
    const name = cell.replace(/[^a-z]/gi, '').toLowerCase();
    const column = BACKUP_COLUMNS.find((c) => c.toLowerCase() === name);
    if (column && !columns.has(column)) columns.set(column, index);
  });
  return columns;
}

const REQUIRED_BACKUP_COLUMNS: BackupColumn[] = [
  'productId',
  'crossBuy',
  'crossSave',
  'sharedAchievements',
];

function readCsvBackup(text: string): BackupRow[] | null {
  for (const delimiter of [',', ';', '\t']) {
    const rows = parseCsv(text, delimiter);
    const first = rows[0]?.cells;
    if (!first) return null;

    let columns = mapHeader(first);
    let dataRows = rows.slice(1);
    if (!REQUIRED_BACKUP_COLUMNS.every((column) => columns.has(column))) {
      // Sin encabezado: se reconoce por la forma de la primera fila exportada
      const looksLikeBackup =
        first.length >= 7 &&
        isBackupStatus(first[2]) &&
        first.slice(3, 6).every((cell) => parseBoolean(cell) !== null);
      if (!looksLikeBackup) continue;
      columns = new Map(BACKUP_COLUMNS.map((column, index) => [column, index]));
      dataRows = rows;
    }

    return dataRows.map(({ lineNumber, raw, cells }) => ({
      lineNumber,
      raw,
      values: Object.fromEntries(
        [...columns].map(([column, index]) => [column, cells[index]])
      ),
    }));
  }
  return null;
}

function looksLikeJson(text: string): boolean {
  return /^\s*(\[\s*)?\{/.test(text) || /^\s*\[\s*\]\s*$/.test(text);
}

function readJsonBackup(text: string): BackupRow[] | null {
  try {
    const data: unknown = JSON.parse(text);
    const items: unknown[] = Array.isArray(data) ? data : [data];
    return items.map((item, index) => {
      const values =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>)
          : {};
      return {
        lineNumber: index + 1,
        raw: JSON.stringify(item).slice(0, 200),
        values: { ...values, title: values.titleSnapshot ?? values.title },
      };
    });
  } catch {
    return null;
  }
}

function resolveBackupRows(
  rows: BackupRow[],
  byId: Map<string, GameDeal>
): BulkParseResult {
  const matched: BulkPreviewMatch[] = [];
  const unmatched: BulkPreviewUnmatched[] = [];

  for (const { lineNumber, raw, values } of rows) {
    const reject = (reason: string) =>
      unmatched.push({ lineNumber, rawInput: raw, reason });

    const rawId =
      typeof values.productId === 'string' ? values.productId.trim() : '';
    if (!rawId || sanitizeProductId(rawId) !== rawId) {
      reject('Product ID vacío o no válido');
      continue;
    }

    const crossBuy = parseBoolean(values.crossBuy);
    const crossSave = parseBoolean(values.crossSave);
    const sharedAchievements = parseBoolean(values.sharedAchievements);
    if (crossBuy === null || crossSave === null || sharedAchievements === null) {
      reject('Cross-Buy, Cross-Save o logros sin un valor verdadero/falso');
      continue;
    }

    const flags: CurationFlags = { crossBuy, crossSave, sharedAchievements };
    if (values.status && values.status !== deriveCurationStatus(flags)) {
      reject('El estado no coincide con Cross-Buy, Cross-Save y logros');
      continue;
    }

    const deal = byId.get(rawId.toLowerCase());
    const backupTitle =
      typeof values.title === 'string' ? values.title.trim() : '';
    matched.push({
      lineNumber,
      rawInput: raw,
      productId: deal ? sanitizeProductId(deal.storeProductId) : rawId,
      title: deal?.title ?? (backupTitle || rawId),
      matchKind: deal ? 'exact_id' : 'backup_only',
      outcome: flags,
      note: typeof values.note === 'string' ? values.note.trim() : '',
    });
  }

  return { source: 'backup', matched, ambiguous: [], unmatched };
}

// ---------------------------------------------------------------------------
// Listas escritas a mano: «título_o_id, estado, nota»
// ---------------------------------------------------------------------------

interface ParsedLine {
  query: string;
  action: BulkActionMode | null;
  note: string;
  /** La línea se pudo partir de varias formas: el resultado debe confirmarse. */
  uncertain: boolean;
}

/**
 * Separa título, estado y nota sin romper títulos que contienen comas o punto y coma
 * («Warhammer 40,000», «Steins;Gate»): primero busca una separación cuyo inicio sea un
 * juego conocido y, si no la hay, la primera columna que sea un estado válido.
 */
function parseListLine(
  line: string,
  isKnownGame: (text: string) => boolean
): ParsedLine {
  if (isKnownGame(line)) {
    return { query: line, action: null, note: '', uncertain: false };
  }

  const splits = ['\t', ';', ',']
    .filter((delimiter) => line.includes(delimiter))
    .map((delimiter) => splitLine(line, delimiter))
    .filter((columns) => columns.length > 1);

  const withAction: ParsedLine[] = [];
  const withNote: ParsedLine[] = [];
  for (const columns of splits) {
    for (let k = columns.length - 1; k >= 1; k--) {
      const query = columns.slice(0, k).join(', ');
      if (!query) continue;
      const action = parseActionToken(columns[k]);
      if (action) {
        const note = columns.slice(k + 1).join(', ').trim();
        withAction.push({ query, action, note, uncertain: false });
      } else if (isKnownGame(query)) {
        const note = columns.slice(k).join(', ').trim();
        withNote.push({ query, action: null, note, uncertain: false });
      }
    }
  }

  const exact = withAction.find((option) => isKnownGame(option.query));
  if (exact) return exact;
  if (withNote.length > 0) return withNote[0];
  // El estado va justo después del título: gana la columna más a la izquierda
  if (withAction.length > 0) {
    return withAction.reduce((best, option) =>
      option.query.length < best.query.length ? option : best
    );
  }
  if (splits.length > 0) {
    const [first, ...rest] = splits[0];
    return {
      query: first,
      action: null,
      note: rest.join(', ').trim(),
      uncertain: true,
    };
  }
  return { query: line, action: null, note: '', uncertain: false };
}

function isListHeader(line: string): boolean {
  const first = normalizeMatchKey(line.split(/[\t;,]/)[0]);
  return (
    /[\t;,]/.test(line) &&
    ['productid', 'product id', 'titulo', 'title'].includes(first)
  );
}

function resolveListLines(
  text: string,
  defaultAction: BulkActionMode,
  defaultNote: string,
  allDeals: GameDeal[],
  byId: Map<string, GameDeal>
): BulkParseResult {
  const byTitle = new Map<string, GameDeal[]>();
  for (const deal of allDeals) {
    const key = normalizeMatchKey(deal.title);
    const list = byTitle.get(key);
    if (list) list.push(deal);
    else byTitle.set(key, [deal]);
  }
  const isKnownGame = (value: string) =>
    byId.has(value.trim().toLowerCase()) ||
    byTitle.has(normalizeMatchKey(value));

  const matched: BulkPreviewMatch[] = [];
  const ambiguous: BulkPreviewAmbiguous[] = [];
  const unmatched: BulkPreviewUnmatched[] = [];

  text.split(/\r?\n/).forEach((lineText, index) => {
    const line = lineText.trim();
    if (!line || line.startsWith('#')) return;
    if (index === 0 && isListHeader(line) && !isKnownGame(line)) return;

    const parsed = parseListLine(line, isKnownGame);
    const base = {
      lineNumber: index + 1,
      rawInput: line,
      outcome: outcomeForAction(parsed.action ?? defaultAction),
      note: parsed.note || defaultNote.trim(),
    };
    const pushMatch = (
      deal: GameDeal,
      matchKind: BulkPreviewMatch['matchKind']
    ) =>
      matched.push({
        ...base,
        productId: sanitizeProductId(deal.storeProductId),
        title: deal.title,
        matchKind,
      });

    const byIdMatch = byId.get(parsed.query.toLowerCase());
    if (byIdMatch) {
      pushMatch(byIdMatch, 'exact_id');
      return;
    }

    const query = normalizeMatchKey(parsed.query);
    const exactTitles = query ? (byTitle.get(query) ?? []) : [];
    if (exactTitles.length === 1) {
      pushMatch(exactTitles[0], 'exact_title');
      return;
    }
    if (exactTitles.length > 1) {
      ambiguous.push({ ...base, candidates: exactTitles.slice(0, 8) });
      return;
    }

    // Coincidencia parcial por subcadena cuando el término tiene al menos 4 caracteres
    const partial =
      query.length >= 4
        ? [...byTitle].flatMap(([title, deals]) =>
            title.includes(query) || (title.length >= 5 && query.includes(title))
              ? deals
              : []
          )
        : [];
    if (partial.length === 1 && !parsed.uncertain) {
      pushMatch(partial[0], 'partial_title');
    } else if (partial.length > 0 && partial.length <= 10) {
      ambiguous.push({ ...base, candidates: partial });
    } else {
      unmatched.push({ lineNumber: index + 1, rawInput: line });
    }
  });

  return { source: 'list', matched, ambiguous, unmatched };
}

export function parseBulkCurationInput(
  rawText: string,
  defaultAction: BulkActionMode,
  defaultNote: string,
  allDeals: GameDeal[]
): BulkParseResult {
  const text = rawText.replace(/^\uFEFF/, '');
  const byId = new Map<string, GameDeal>();
  for (const deal of allDeals) {
    byId.set(sanitizeProductId(deal.storeProductId).toLowerCase(), deal);
  }

  if (looksLikeJson(text)) {
    const rows = readJsonBackup(text);
    if (rows) return resolveBackupRows(rows, byId);
    return {
      source: 'backup',
      matched: [],
      ambiguous: [],
      unmatched: [
        {
          lineNumber: 1,
          rawInput: text.trim().slice(0, 80),
          reason: 'El JSON está incompleto o dañado',
        },
      ],
    };
  }

  const backupRows = readCsvBackup(text);
  if (backupRows) return resolveBackupRows(backupRows, byId);

  return resolveListLines(text, defaultAction, defaultNote, allDeals, byId);
}
