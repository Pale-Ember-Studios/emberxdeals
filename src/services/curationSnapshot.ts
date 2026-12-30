/**
 * Copia pública y compacta de toda la curación en un solo documento de Firestore.
 * Los visitantes leen este documento (1 lectura) en vez de la colección completa.
 */
import {
  deriveCurationStatus,
  type CatalogCuration,
} from '../types/curation';

export const SNAPSHOT_SCHEMA_VERSION = 1;

/** Límite de Firestore: 1 MiB por documento. Se deja margen para los demás campos. */
export const SNAPSHOT_MAX_BYTES = 1_000_000;

const CROSS_BUY = 1;
const CROSS_SAVE = 2;
const SHARED_ACHIEVEMENTS = 4;

type SnapshotEntry = [productId: string, flags: number, note?: string];

/** El resultado no depende del orden de entrada: sirve para detectar si algo cambió. */
export function encodeCurationSnapshot(curations: CatalogCuration[]): string {
  const entries = curations
    .map((c): SnapshotEntry => {
      const flags =
        (c.crossBuy ? CROSS_BUY : 0) |
        (c.crossSave ? CROSS_SAVE : 0) |
        (c.sharedAchievements ? SHARED_ACHIEVEMENTS : 0);
      return c.note ? [c.productId, flags, c.note] : [c.productId, flags];
    })
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return JSON.stringify(entries);
}

/** Devuelve `null` si el documento no tiene el formato esperado. */
export function decodeCurationSnapshot(
  schemaVersion: unknown,
  payload: unknown,
  updatedAtMs: number
): CatalogCuration[] | null {
  if (schemaVersion !== SNAPSHOT_SCHEMA_VERSION || typeof payload !== 'string') {
    return null;
  }
  try {
    const entries: unknown = JSON.parse(payload);
    if (!Array.isArray(entries)) return null;
    return entries.map((entry) => {
      const [productId, bits, note] = entry as SnapshotEntry;
      if (typeof productId !== 'string' || typeof bits !== 'number') {
        throw new Error('Entrada no válida');
      }
      const flags = {
        crossBuy: Boolean(bits & CROSS_BUY),
        crossSave: Boolean(bits & CROSS_SAVE),
        sharedAchievements: Boolean(bits & SHARED_ACHIEVEMENTS),
      };
      return {
        ...flags,
        productId,
        titleSnapshot: '',
        status: deriveCurationStatus(flags),
        note: typeof note === 'string' ? note : '',
        updatedByUid: '',
        createdAtMs: updatedAtMs,
        updatedAtMs,
      };
    });
  } catch {
    return null;
  }
}
