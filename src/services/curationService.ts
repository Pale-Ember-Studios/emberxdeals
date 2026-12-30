import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firestore';
import type { BulkOutcome } from './curationBackup';
import {
  decodeCurationSnapshot,
  encodeCurationSnapshot,
  SNAPSHOT_MAX_BYTES,
  SNAPSHOT_SCHEMA_VERSION,
} from './curationSnapshot';
import {
  CURATION_NOTE_MAX,
  CURATION_TITLE_MAX,
  deriveCurationStatus,
  type CatalogCuration,
  type CurationFlags,
  type CurationSaveInput,
  type CurationStatus,
} from '../types/curation';
import { sanitizeProductId } from '../utils/productId';

const COLLECTION_NAME = 'catalogCurations';
const SNAPSHOT_PATH = 'catalogSnapshots/playAnywhere';

function requireDb(): Firestore {
  if (!db) {
    throw new Error('Firebase Firestore no está configurado en este entorno.');
  }
  return db;
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function sanitizeText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

function parseStatus(raw: unknown, fallbackFlags: CurationFlags): CurationStatus {
  if (raw === 'verified' || raw === 'partial' || raw === 'excluded') {
    return raw;
  }
  return deriveCurationStatus(fallbackFlags);
}

/** `isServerState` es falso con datos de caché o con escrituras aún sin confirmar. */
export function subscribeCatalogCurations(
  onData: (curations: CatalogCuration[], isServerState: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, COLLECTION_NAME);

  return onSnapshot(
    colRef,
    // Sin esto no se notifica el paso de «escritura pendiente» a «confirmada»
    { includeMetadataChanges: true },
    (snapshot) => {
      const items: CatalogCuration[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const crossBuy = Boolean(d.crossBuy);
        const crossSave = Boolean(d.crossSave);
        const sharedAchievements = Boolean(d.sharedAchievements);
        const status = parseStatus(d.status, {
          crossBuy,
          crossSave,
          sharedAchievements,
        });
        return {
          productId:
            typeof d.productId === 'string' && d.productId.trim()
              ? d.productId
              : docSnap.id,
          titleSnapshot:
            typeof d.titleSnapshot === 'string' ? d.titleSnapshot : '',
          status,
          crossBuy,
          crossSave,
          sharedAchievements,
          note: typeof d.note === 'string' ? d.note : '',
          updatedByUid:
            typeof d.updatedByUid === 'string' ? d.updatedByUid : '',
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      const { fromCache, hasPendingWrites } = snapshot.metadata;
      onData(items, !fromCache && !hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Curación para visitantes: lee solo la copia pública. Si aún no existe, no se puede leer
 * (reglas sin publicar) o tiene otro formato, usa la colección completa como antes.
 */
export function subscribePublicCurations(
  onData: (curations: CatalogCuration[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  let stopped = false;
  let unsubscribe: Unsubscribe = () => {};

  const useFullCollection = () => {
    if (stopped) return;
    unsubscribe();
    unsubscribe = subscribeCatalogCurations(onData, onError);
  };

  unsubscribe = onSnapshot(
    doc(firestore, SNAPSHOT_PATH),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const items = decodeCurationSnapshot(
          data.schemaVersion,
          data.payload,
          toMillis(data.updatedAt)
        );
        if (items) onData(items);
        else useFullCollection();
        return;
      }
      // Sin conexión o con la cuota agotada, «no existe» solo significa que no está en
      // caché: leer la colección empeoraría las cosas. La suscripción sigue reintentando.
      if (snap.metadata.fromCache) onData([]);
      else useFullCollection();
    },
    (error) => {
      if (error.code === 'permission-denied') useFullCollection();
      else onError(error);
    }
  );

  return () => {
    stopped = true;
    unsubscribe();
  };
}

/** Actualiza la copia pública solo si su contenido cambió. */
export async function publishCurationSnapshot(
  curations: CatalogCuration[]
): Promise<void> {
  const firestore = requireDb();
  const payload = encodeCurationSnapshot(curations);
  if (new TextEncoder().encode(payload).length > SNAPSHOT_MAX_BYTES) {
    throw new Error('La curación supera el tamaño máximo de un documento.');
  }

  const docRef = doc(firestore, SNAPSHOT_PATH);
  const current = await getDocFromServer(docRef);
  if (
    current.exists() &&
    current.data().schemaVersion === SNAPSHOT_SCHEMA_VERSION &&
    current.data().payload === payload
  ) {
    return;
  }

  await setDoc(docRef, {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    count: curations.length,
    payload,
    updatedAt: serverTimestamp(),
  });
}

export async function saveCatalogCuration(
  adminUid: string,
  input: CurationSaveInput,
  hasExistingDoc: boolean
): Promise<CatalogCuration> {
  const firestore = requireDb();
  const productId = sanitizeProductId(input.productId);
  const titleSnapshot =
    sanitizeText(input.titleSnapshot, CURATION_TITLE_MAX) || 'Juego Xbox';
  const note = sanitizeText(input.note, CURATION_NOTE_MAX);
  const crossBuy = Boolean(input.crossBuy);
  const crossSave = Boolean(input.crossSave);
  // Si se descarta (ni crossBuy ni crossSave), sharedAchievements pasa a false por claridad
  const sharedAchievements =
    !crossBuy && !crossSave ? false : Boolean(input.sharedAchievements);
  const status = deriveCurationStatus({
    crossBuy,
    crossSave,
    sharedAchievements,
  });

  const docPath = `${COLLECTION_NAME}/${productId}`;
  const docRef = doc(firestore, COLLECTION_NAME, productId);
  const now = serverTimestamp();

  if (hasExistingDoc) {
    try {
      await updateDoc(docRef, {
        titleSnapshot,
        status,
        crossBuy,
        crossSave,
        sharedAchievements,
        note,
        updatedByUid: adminUid,
        updatedAt: now,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        productId,
        titleSnapshot,
        status,
        crossBuy,
        crossSave,
        sharedAchievements,
        note,
        updatedByUid: adminUid,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  const nowMs = Date.now();
  return {
    productId,
    titleSnapshot,
    status,
    crossBuy,
    crossSave,
    sharedAchievements,
    note,
    updatedByUid: adminUid,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export async function deleteCatalogCuration(productIdRaw: string): Promise<void> {
  const firestore = requireDb();
  const productId = sanitizeProductId(productIdRaw);
  const docPath = `${COLLECTION_NAME}/${productId}`;
  const docRef = doc(firestore, COLLECTION_NAME, productId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export interface BulkCurationOperation {
  productId: string;
  titleSnapshot: string;
  outcome: BulkOutcome;
  note: string;
}

export async function batchApplyCatalogCurations(
  adminUid: string,
  operations: BulkCurationOperation[],
  existingProductIds: Set<string>,
  onProgress?: (processed: number, total: number) => void
): Promise<number> {
  if (operations.length === 0) return 0;

  const firestore = requireDb();
  const CHUNK_SIZE = 350;
  let processed = 0;

  // Deduplicar por productId conservando la última operación
  const deduped = new Map<string, BulkCurationOperation>();
  for (const op of operations) {
    const pid = sanitizeProductId(op.productId);
    deduped.set(pid, { ...op, productId: pid });
  }
  const uniqueOps = Array.from(deduped.values());

  try {
    for (let i = 0; i < uniqueOps.length; i += CHUNK_SIZE) {
      const chunk = uniqueOps.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(firestore);
      const now = serverTimestamp();

      for (const op of chunk) {
        const docRef = doc(firestore, COLLECTION_NAME, op.productId);
        const exists = existingProductIds.has(op.productId);

        if (op.outcome === null) {
          if (exists) {
            batch.delete(docRef);
          }
          continue;
        }

        const { crossBuy, crossSave } = op.outcome;
        const sharedAchievements =
          (crossBuy || crossSave) && op.outcome.sharedAchievements;
        const status = deriveCurationStatus({
          crossBuy,
          crossSave,
          sharedAchievements,
        });
        const titleSnapshot =
          sanitizeText(op.titleSnapshot, CURATION_TITLE_MAX) || 'Juego Xbox';
        const note = sanitizeText(op.note, CURATION_NOTE_MAX);

        if (exists) {
          batch.update(docRef, {
            titleSnapshot,
            status,
            crossBuy,
            crossSave,
            sharedAchievements,
            note,
            updatedByUid: adminUid,
            updatedAt: now,
          });
        } else {
          batch.set(docRef, {
            productId: op.productId,
            titleSnapshot,
            status,
            crossBuy,
            crossSave,
            sharedAchievements,
            note,
            updatedByUid: adminUid,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      await batch.commit();
      processed += chunk.length;
      onProgress?.(processed, uniqueOps.length);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTION_NAME);
  }

  return uniqueOps.length;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
