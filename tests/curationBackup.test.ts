import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCurationsCsv,
  parseBulkCurationInput,
} from '../src/services/curationBackup';
import {
  CURATION_PRESETS,
  deriveCurationStatus,
  type CatalogCuration,
  type CurationFlags,
} from '../src/types/curation';
import type { GameDeal } from '../src/types/deals';

const game = (storeProductId: string, title: string) =>
  ({ storeProductId, title }) as GameDeal;

const CATALOG = [
  game('9AAA00000001', 'Hollow Knight: Silksong'),
  game('9AAA00000002', 'Warhammer 40,000: Boltgun'),
  game('9AAA00000003', 'Steins;Gate'),
  game('9AAA00000004', 'Pokémon Falso, Edición «No»'),
  game('9AAA00000005', 'Metro Exodus'),
  game('9AAA00000006', 'Metro 2033 Redux'),
];

const curation = (
  productId: string,
  titleSnapshot: string,
  flags: CurationFlags,
  note = ''
): CatalogCuration => ({
  productId,
  titleSnapshot,
  ...flags,
  status: deriveCurationStatus(flags),
  note,
  updatedByUid: 'admin',
  createdAtMs: 0,
  updatedAtMs: Date.parse('2026-12-01T00:00:00Z'),
});

const FLAGS = {
  verified: { crossBuy: true, crossSave: true, sharedAchievements: true },
  buyOnlyNoAch: { crossBuy: true, crossSave: false, sharedAchievements: false },
  saveOnly: { crossBuy: false, crossSave: true, sharedAchievements: true },
  excluded: { crossBuy: false, crossSave: false, sharedAchievements: false },
};

const BACKUP = [
  curation('9AAA00000001', 'Hollow Knight: Silksong', FLAGS.verified),
  curation('9AAA00000002', 'Warhammer 40,000: Boltgun', FLAGS.buyOnlyNoAch, 'Sin guardado, "comprobado"; ok'),
  curation('9AAA00000003', 'Steins;Gate', FLAGS.saveOnly, 'Dos\nlíneas, con coma'),
  curation('9ZZZ00000099', 'Juego que ya no está visible', FLAGS.excluded, 'Oculto'),
];

const parse = (text: string) =>
  parseBulkCurationInput(text, 'excluded', '', CATALOG);

const summary = (text: string) => {
  const result = parse(text);
  assert.equal(result.source, 'backup');
  assert.deepEqual(result.unmatched, []);
  return result.matched.map((m) => [m.productId, m.outcome, m.note]);
};

const EXPECTED = BACKUP.map((c) => [
  c.productId,
  {
    crossBuy: c.crossBuy,
    crossSave: c.crossSave,
    sharedAchievements: c.sharedAchievements,
  },
  c.note,
]);

describe('restaurar un respaldo propio', () => {
  it('el CSV exportado recupera cada estado y nota', () => {
    assert.deepEqual(summary(buildCurationsCsv(BACKUP)), EXPECTED);
  });

  it('acepta la marca BOM y saltos de línea de Windows', () => {
    const csv = buildCurationsCsv(BACKUP.slice(0, 2)).replace(/\n/g, '\r\n');
    assert.deepEqual(summary(`\uFEFF${csv}\r\n`), EXPECTED.slice(0, 2));
  });

  it('acepta un CSV vuelto a guardar en Excel en español', () => {
    const csv = [
      'productId;title;status;crossBuy;crossSave;sharedAchievements;note;updatedAt',
      '9AAA00000001;Hollow Knight: Silksong;verified;VERDADERO;VERDADERO;VERDADERO;;2026-12-01',
      '9AAA00000002;Warhammer 40,000: Boltgun;partial;VERDADERO;FALSO;FALSO;"Sin guardado, ""comprobado""; ok";2026-12-01',
    ].join('\r\n');
    assert.deepEqual(summary(csv), EXPECTED.slice(0, 2));
  });

  it('reconoce filas exportadas aunque falte el encabezado', () => {
    const rows = buildCurationsCsv(BACKUP).split('\n').slice(1, 3).join('\n');
    assert.deepEqual(summary(rows), EXPECTED.slice(0, 2));
  });

  it('el JSON exportado también se puede restaurar', () => {
    assert.deepEqual(summary(JSON.stringify(BACKUP, null, 2)), EXPECTED);
  });

  it('conserva los juegos que hoy no están en el catálogo visible', () => {
    const hidden = parse(buildCurationsCsv(BACKUP)).matched[3];
    assert.equal(hidden.matchKind, 'backup_only');
    assert.equal(hidden.title, 'Juego que ya no está visible');
  });

  it('rechaza filas dañadas en vez de adivinar', () => {
    const result = parse(
      [
        'productId,title,status,crossBuy,crossSave,sharedAchievements,note,updatedAt',
        '9AAA00000001,Hollow Knight,excluded,true,true,true,,',
        '9AAA00000005,Metro Exodus,verified,,true,true,,',
        ',Sin ID,verified,true,true,true,,',
      ].join('\n')
    );
    assert.equal(result.matched.length, 0);
    assert.equal(result.unmatched.length, 3);
  });

  it('un JSON cortado no aplica ningún cambio', () => {
    const cut = JSON.stringify(BACKUP, null, 2).slice(0, -40);
    const result = parse(cut);
    assert.equal(result.matched.length + result.ambiguous.length, 0);
    assert.equal(result.unmatched.length, 1);
  });
});

describe('listas escritas a mano', () => {
  const one = (line: string) => {
    const result = parse(line);
    assert.equal(result.source, 'list');
    assert.equal(result.matched.length, 1, line);
    return result.matched[0];
  };

  it('usa la acción por defecto cuando no hay estado', () => {
    const m = one('hollow knight silksong');
    assert.equal(m.productId, '9AAA00000001');
    assert.deepEqual(m.outcome, CURATION_PRESETS.excluded.flags);
  });

  it('respeta el estado y la nota de cada fila', () => {
    const m = one('9AAA00000005, solo cross-buy, Progreso local, en PC');
    assert.equal(m.matchKind, 'exact_id');
    assert.deepEqual(m.outcome, CURATION_PRESETS.only_cross_buy.flags);
    assert.equal(m.note, 'Progreso local, en PC');
  });

  it('no parte títulos con coma o punto y coma', () => {
    const a = one('Warhammer 40,000: Boltgun, verificado, Comprobado');
    assert.equal(a.productId, '9AAA00000002');
    assert.deepEqual(a.outcome, FLAGS.verified);
    assert.equal(a.note, 'Comprobado');

    const b = one('Steins;Gate, verificado');
    assert.equal(b.productId, '9AAA00000003');
    assert.deepEqual(b.outcome, FLAGS.verified);
    assert.equal(one('Steins;Gate').productId, '9AAA00000003');

    const c = one('Warhammer 40,000: Boltgun, muy bueno');
    assert.equal(c.note, 'muy bueno');
    assert.equal(one('Pokémon Falso, Edición «No»').note, '');
  });

  it('pide confirmar cuando solo coincide un trozo de un título con coma', () => {
    const result = parse('Warhammer 40,000: Space Marine 2');
    assert.equal(result.matched.length, 0);
    assert.equal(result.ambiguous.length, 1);
  });

  it('restablece a «Sin comprobar» y salta encabezado y comentarios', () => {
    const result = parse('titulo,estado\n# nota\nMetro Exodus,sin comprobar');
    assert.equal(result.matched.length, 1);
    assert.equal(result.matched[0].outcome, null);
    assert.equal(result.matched[0].lineNumber, 3);
  });

  it('marca como ambiguo un término que coincide con varios juegos', () => {
    assert.equal(parse('metro, verificado').ambiguous[0].candidates.length, 2);
  });
});
