import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCatalogSearch,
  hasShareableFilters,
  INITIAL_FILTERS,
  readCatalogFilters,
  readOpenProductId,
} from '../src/utils/catalogUrl';
import type { FilterState } from '../src/types/deals';

const roundTrip = (changes: Partial<FilterState>) => {
  const filters = { ...INITIAL_FILTERS, ...changes };
  assert.deepEqual(
    { ...INITIAL_FILTERS, ...readCatalogFilters(buildCatalogSearch(filters)) },
    filters
  );
};

describe('enlaces del catálogo', () => {
  it('sin filtros la dirección queda limpia', () => {
    assert.equal(buildCatalogSearch(INITIAL_FILTERS), '');
    assert.deepEqual(
      { ...INITIAL_FILTERS, ...readCatalogFilters('') },
      INITIAL_FILTERS
    );
  });

  it('conserva cada filtro al abrir el enlace', () => {
    roundTrip({ searchQuery: 'Pokémon & Zelda = ¿100%?' });
    roundTrip({ onlyOnSale: true, onlyGamePassDeals: true });
    roundTrip({ onlyHistoricalLow: true, onlyGamePass: true });
    roundTrip({ hidePartialPlayAnywhere: true, maxPriceMxn: 0 });
    roundTrip({ maxPriceMxn: 99999 });
    for (const availabilityFilter of ['available', 'free', 'coming_soon', 'bundle_only'] as const) {
      roundTrip({ availabilityFilter });
    }
    for (const handheldFilter of ['playable_any', 'verified', 'playable', 'unsupported', 'unknown'] as const) {
      roundTrip({ handheldFilter });
    }
    for (const curationFilter of ['verified', 'partial', 'only_cross_buy', 'only_cross_save', 'no_shared_achievements', 'unverified'] as const) {
      roundTrip({ curationFilter });
    }
    roundTrip({ sortBy: 'price_asc' });
    roundTrip({ sortBy: 'title_asc' });
  });

  it('usa parámetros legibles', () => {
    assert.equal(
      buildCatalogSearch(
        { ...INITIAL_FILTERS, onlyOnSale: true, maxPriceMxn: 250 },
        '9NBLGGH4NNS1'
      ),
      '?oferta=1&precio=250&juego=9NBLGGH4NNS1'
    );
  });

  it('no incluye las listas personales', () => {
    const filters = {
      ...INITIAL_FILTERS,
      selectedListId: 'privada',
      hideOwned: true,
    };
    assert.equal(buildCatalogSearch(filters), '');
    assert.equal(hasShareableFilters(filters), false);
  });

  it('ignora valores inventados', () => {
    const filters = readCatalogFilters(
      '?oferta=si&precio=-5&portatil=__proto__&pa=constructor&orden=azar&disponibilidad=toString'
    );
    assert.deepEqual({ ...INITIAL_FILTERS, ...filters }, INITIAL_FILTERS);
    assert.equal(readCatalogFilters('?precio=1e9').maxPriceMxn, null);
    assert.equal(
      readCatalogFilters(`?q=${'a'.repeat(5000)}`).searchQuery.length,
      100
    );
  });

  it('respeta parámetros ajenos y cierra el juego sin perderlos', () => {
    assert.equal(
      buildCatalogSearch(INITIAL_FILTERS, null, '?utm_source=x&juego=9A&oferta=1'),
      '?utm_source=x'
    );
  });

  it('lee el juego abierto', () => {
    assert.equal(readOpenProductId('?juego=9NBLGGH4NNS1'), '9NBLGGH4NNS1');
    assert.equal(readOpenProductId('?juego='), null);
    assert.equal(readOpenProductId(''), null);
    assert.equal(readOpenProductId('?juego=<img>9A'), 'img9A');
  });

  it('solo el orden no cuenta como búsqueda para compartir', () => {
    assert.equal(
      hasShareableFilters({ ...INITIAL_FILTERS, sortBy: 'price_asc' }),
      false
    );
    assert.equal(
      hasShareableFilters({ ...INITIAL_FILTERS, searchQuery: 'metro' }),
      true
    );
  });
});
