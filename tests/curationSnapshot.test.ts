import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decodeCurationSnapshot,
  encodeCurationSnapshot,
  SNAPSHOT_MAX_BYTES,
  SNAPSHOT_SCHEMA_VERSION,
} from '../src/services/curationSnapshot';
import {
  deriveCurationStatus,
  type CatalogCuration,
} from '../src/types/curation';

const curation = (
  productId: string,
  bits: number,
  note = ''
): CatalogCuration => {
  const flags = {
    crossBuy: Boolean(bits & 1),
    crossSave: Boolean(bits & 2),
    sharedAchievements: Boolean(bits & 4),
  };
  return {
    productId,
    ...flags,
    status: deriveCurationStatus(flags),
    note,
    titleSnapshot: 'Título',
    updatedByUid: 'uid-privado',
    createdAtMs: 1,
    updatedAtMs: 2,
  };
};

describe('copia pública de la curación', () => {
  it('conserva las 8 combinaciones, su estado y la nota', () => {
    const all = Array.from({ length: 8 }, (_, bits) =>
      curation(`9ID${bits}`, bits, bits % 2 ? 'Acentos y «comillas»' : '')
    );
    const decoded = decodeCurationSnapshot(
      SNAPSHOT_SCHEMA_VERSION,
      encodeCurationSnapshot(all),
      99
    );
    const pick = (c: CatalogCuration) => [
      c.productId,
      c.crossBuy,
      c.crossSave,
      c.sharedAchievements,
      c.status,
      c.note,
    ];
    assert.deepEqual(decoded?.map(pick), all.map(pick));
    assert.equal(decoded?.[0].updatedAtMs, 99);
  });

  it('no cambia con el orden y no incluye el UID', () => {
    const items = [curation('9B', 7), curation('9A', 0), curation('9C', 3)];
    const payload = encodeCurationSnapshot(items);
    assert.equal(payload, encodeCurationSnapshot([...items].reverse()));
    assert.ok(!payload.includes('uid-privado'));
  });

  it('cabe todo el catálogo con notas en un documento', () => {
    const items = Array.from({ length: 3100 }, (_, i) =>
      curation(`9N${String(i).padStart(10, '0')}`, 7, 'n'.repeat(240))
    );
    const bytes = new TextEncoder().encode(encodeCurationSnapshot(items)).length;
    assert.ok(bytes < SNAPSHOT_MAX_BYTES, `${bytes} bytes`);
  });

  it('descarta formatos desconocidos o dañados', () => {
    assert.equal(decodeCurationSnapshot(2, '[]', 0), null);
    assert.equal(decodeCurationSnapshot(SNAPSHOT_SCHEMA_VERSION, '[["9A"', 0), null);
    assert.equal(decodeCurationSnapshot(SNAPSHOT_SCHEMA_VERSION, '[[1,2]]', 0), null);
    assert.equal(decodeCurationSnapshot(SNAPSHOT_SCHEMA_VERSION, undefined, 0), null);
    assert.deepEqual(decodeCurationSnapshot(SNAPSHOT_SCHEMA_VERSION, '[]', 0), []);
  });
});
