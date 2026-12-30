import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slugify as syncSlugify } from '../scripts/sync-xbox.mjs';
import { getSizedCoverUrl } from '../src/utils/covers';
import { normalizeSearchText, slugify } from '../src/utils/text';

const finds = (title: string, query: string) =>
  normalizeSearchText(title).includes(normalizeSearchText(query));

describe('búsqueda', () => {
  it('no distingue acentos, mayúsculas ni signos', () => {
    assert.ok(finds('Pokémon™ Legends', 'pokemon legends'));
    assert.ok(finds('Ori and the Will of the Wisps', 'ORÍ'));
    assert.ok(finds('Assassin’s Creed® Mirage', 'assassins creed mirage'));
    assert.ok(finds("Baldur's Gate 3", 'baldur’s gate'));
    assert.ok(finds('Marvel Spider-Man', 'spider man'));
    assert.ok(finds('STEINS;GATE', 'steins gate'));
    assert.ok(finds('Año Nuevo', 'ano'));
  });

  it('sigue distinguiendo títulos y conserva otros alfabetos', () => {
    assert.equal(finds('Metro Exodus', 'metroid'), false);
    assert.ok(finds('東京 Xanadu', '東京'));
    assert.equal(normalizeSearchText('  ¡!  '), '');
  });
});

describe('enlace a Xbox Store', () => {
  it('coincide con el que genera el sync', () => {
    assert.equal(slugify('Pokémon™: ¡Edición Año 2!'), 'pokemon-edicion-ano-2');
    for (const title of [
      'Pokémon™: ¡Edición Año 2!',
      "  Baldur's Gate 3 – Deluxe  ",
      '東京 Xanadu',
      '東京',
      'a'.repeat(200),
    ]) {
      assert.equal(slugify(title), syncSlugify(title));
    }
  });
});

describe('tamaño de las portadas', () => {
  const cover = 'https://store-images.s-microsoft.com/image/apps.1.2.3';

  it('pide a Xbox el ancho necesario', () => {
    assert.equal(
      getSizedCoverUrl(cover, 640),
      `${cover}?w=640&q=80&format=jpg`
    );
  });

  it('no toca otras direcciones', () => {
    for (const src of [
      `${cover}?w=200`,
      'https://example.com/a.jpg',
      'https://store-images.s-microsoft.com.example.com/a',
      'no es una url',
    ]) {
      assert.equal(getSizedCoverUrl(src, 640), src);
    }
  });
});
