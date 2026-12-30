import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  computeHistoricalLows,
  computeRefreshCoverage,
  describeSupabaseKey,
  hideListings,
  isBrowseCaptureComplete,
  paginateBrowseInPage,
  selectListingsToHide,
  shouldProcessAsPlayAnywhere,
  upsertSingleProduct,
} from '../scripts/sync-xbox.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const pid = (n) => `9TEST${String(n).padStart(7, '0')}`;

function browsePage(pageNumber, { totalPages, perPage = 2 }) {
  const ids = Array.from({ length: perPage }, (_, i) =>
    pid(pageNumber * perPage + i)
  );
  return {
    productSummaries: ids.map((productId) => ({ productId, title: productId })),
    channels: {
      BROWSE: {
        totalItems: totalPages * perPage,
        encodedCT: pageNumber + 1 < totalPages ? `ct${pageNumber + 1}` : '',
      },
    },
  };
}

/** Simula Xbox: `failures[cursor]` es la lista de fallas antes de responder bien. */
function mockXbox({ totalPages, failures = {} }) {
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    const cursor = JSON.parse(options.body).EncodedCT;
    calls.push(cursor);
    const failure = failures[cursor]?.shift();
    if (failure === 'red') throw new TypeError('Failed to fetch');
    if (failure) return new Response('error', { status: failure });
    return Response.json(browsePage(Number(cursor.slice(2)), { totalPages }));
  };
  return calls;
}

const paginate = (overrides = {}) =>
  paginateBrowseInPage({
    apiUrl: 'https://xbox.test/browse',
    headers: {},
    baseBody: {},
    startCT: 'ct0',
    maxPages: 180,
    maxExpectedTotal: 6000,
    existingIds: [],
    retryDelaysMs: [1, 1, 1],
    ...overrides,
  });

describe('paginación de Xbox Browse', () => {
  it('se recupera de HTTP 500, 429 y cortes de red sin perder páginas', async () => {
    const calls = mockXbox({
      totalPages: 4,
      failures: { ct1: [500, 500], ct2: ['red'], ct3: [429] },
    });
    const result = await paginate();

    assert.equal(result.ids.length, 8);
    assert.equal(result.retries, 4);
    assert.equal(result.stopReason, 'sin_mas_cursor');
    assert.deepEqual(calls, [
      'ct0', 'ct1', 'ct1', 'ct1', 'ct2', 'ct2', 'ct3', 'ct3',
    ]);
  });

  it('conserva lo capturado y reporta la falla si Xbox no se recupera', async () => {
    mockXbox({ totalPages: 4, failures: { ct2: [500, 500, 500, 500] } });
    const result = await paginate();

    assert.equal(result.ids.length, 4);
    assert.equal(result.stopReason, 'HTTP 500');
  });

  it('no reintenta errores permanentes', async () => {
    const calls = mockXbox({ totalPages: 4, failures: { ct0: [403] } });
    const result = await paginate();

    assert.equal(calls.length, 1);
    assert.equal(result.stopReason, 'HTTP 403');
  });

  it('distingue capturas completas de incompletas con cifras reales', () => {
    const capture = (capturedCount, totalItems, stopReason) =>
      isBrowseCaptureComplete({ capturedCount, totalItems, stopReason });

    assert.equal(capture(3007, 3096, 'sin_mas_cursor'), true); // 29 dic
    assert.equal(capture(808, 3082, 'HTTP 500'), false); // 19 dic
    assert.equal(capture(215, 3096, 'sin_mas_cursor'), false);
    assert.equal(capture(3007, null, 'sin_mas_cursor'), false);
  });
});

describe('mínimos históricos', () => {
  const available = (publicCurrentPrice, gamePassPrice = null) => ({
    availabilityStatus: 'available',
    publicCurrentPrice,
    gamePassPrice,
  });
  const noPrice = {
    availabilityStatus: 'bundle_only',
    publicCurrentPrice: 0,
    gamePassPrice: null,
  };

  it('un día sin precio no borra el mínimo', () => {
    const before = { lowestPrice: 99, lowestGamePassPrice: 79 };
    const during = computeHistoricalLows(before, noPrice);
    assert.deepEqual(during, before);
    assert.deepEqual(computeHistoricalLows(during, available(599)), before);
  });

  it('una oferta de Game Pass igual al mínimo público no lo sube', () => {
    assert.deepEqual(
      computeHistoricalLows(
        { lowestPrice: 299, lowestGamePassPrice: null },
        available(599, 299)
      ),
      { lowestPrice: 299, lowestGamePassPrice: 299 }
    );
  });

  it('registra mínimos nuevos y el primer precio de un juego', () => {
    assert.equal(
      computeHistoricalLows({ lowestPrice: 299 }, available(149.5)).lowestPrice,
      149.5
    );
    assert.deepEqual(computeHistoricalLows(undefined, available(599)), {
      lowestPrice: 599,
      lowestGamePassPrice: null,
    });
    assert.equal(computeHistoricalLows(undefined, noPrice).lowestPrice, 0);
  });
});

function listing(overrides = {}) {
  return {
    id: 'listing-1',
    isVisible: true,
    updatedAtMs: Date.now(),
    lowestPrice: 99,
    lowestGamePassPrice: null,
    ...overrides,
  };
}

function product(productId, { listPrice = 599, msrp = 599 } = {}) {
  return {
    ProductId: productId,
    LocalizedProperties: [{ ProductTitle: 'Juego X', PublisherName: 'Editor' }],
    DisplaySkuAvailabilities: [
      {
        Sku: { Properties: {} },
        Availabilities: [
          {
            Actions: ['Purchase'],
            OrderManagementData: { Price: { ListPrice: listPrice, MSRP: msrp } },
          },
        ],
      },
    ],
  };
}

/** Supabase falso que registra cada escritura y falla si alguien intenta borrar. */
function fakeSupabase() {
  const writes = [];
  return {
    writes,
    from: (table) => ({
      upsert: (payload) => {
        writes.push({ table, payload });
        return {
          select: () => ({
            single: async () => ({ data: { id: `${table}-id` }, error: null }),
          }),
        };
      },
      update: (payload) => ({
        in: async (_column, ids) => {
          writes.push({ table, payload, ids });
          return { error: null };
        },
      }),
      delete: () => assert.fail('el sync no debe borrar listados'),
    }),
  };
}

function syncContext(overrides = {}) {
  return {
    knownGamePassIds: new Set(),
    verifiedXpaFromXboxBrowse: new Set(),
    browseSummariesMap: new Map(),
    isBrowseComplete: true,
    existingListingsMap: new Map(),
    capabilities: {
      hasGamePassDealFlag: true,
      hasDualPricingColumns: true,
      hasHandheldColumn: true,
    },
    detailFailedIds: new Set(),
    refreshedIds: new Set(),
    stats: { skippedNotPlayAnywhere: 0, skippedUnconfirmedPrice: 0 },
    ...overrides,
  };
}

describe('juegos ya publicados', () => {
  it('se siguen actualizando si la captura de Xbox quedó incompleta', async () => {
    const id = pid(1);
    const context = syncContext({
      isBrowseComplete: false,
      existingListingsMap: new Map([[id, listing()]]),
    });
    const supabase = fakeSupabase();
    await upsertSingleProduct(supabase, product(id), context);

    const saved = supabase.writes.find((w) => w.table === 'store_listings');
    assert.equal(saved.payload.current_price, 599);
    assert.equal(saved.payload.lowest_price, 99);
    assert.equal(saved.payload.is_play_anywhere, true);
    assert.ok(!('handheld_compatibility' in saved.payload));
    assert.ok(context.refreshedIds.has(id));
  });

  it('una captura incompleta no agrega juegos sin confirmar', () => {
    const context = syncContext({ isBrowseComplete: false });
    assert.equal(shouldProcessAsPlayAnywhere(product(pid(2)), context), false);
  });

  it('conserva el último precio si Xbox no respondió por ese juego', async () => {
    const id = pid(1);
    const context = syncContext({
      isBrowseComplete: false,
      existingListingsMap: new Map([[id, listing()]]),
      detailFailedIds: new Set([id]),
    });
    const supabase = fakeSupabase();
    await upsertSingleProduct(supabase, product(id, { listPrice: 1 }), context);

    assert.equal(supabase.writes.length, 0);
    assert.equal(context.stats.skippedUnconfirmedPrice, 1);
  });

  it('mide la cobertura con las cifras del 19 de diciembre', () => {
    const existing = new Map();
    for (let n = 0; n < 3039; n++) existing.set(pid(n), listing());
    existing.set(pid(9999), listing({ isVisible: false }));
    const refreshed = new Set(Array.from({ length: 891 }, (_, n) => pid(n)));

    const coverage = computeRefreshCoverage(existing, refreshed);
    assert.equal(coverage.visibleCount, 3039);
    assert.equal(coverage.refreshedCount, 891);
    assert.ok(coverage.ratio < 0.9);
  });
});

describe('ocultar juegos sin confirmar', () => {
  const now = Date.now();
  const daysAgo = (days) => now - days * 86_400_000;

  function catalog(staleCount, staleDays) {
    const existing = new Map();
    for (let n = 0; n < 100; n++) {
      existing.set(
        pid(n),
        listing({
          id: `l${n}`,
          updatedAtMs: daysAgo(n < staleCount ? staleDays : 1),
        })
      );
    }
    return existing;
  }
  const select = (existingListingsMap, overrides = {}) =>
    selectListingsToHide({
      existingListingsMap,
      refreshedIds: new Set(),
      isBrowseComplete: true,
      now,
      ...overrides,
    });

  it('espera 7 días antes de ocultar', () => {
    assert.equal(select(catalog(2, 6)).listings.length, 0);
    assert.deepEqual(
      select(catalog(2, 8)).listings.map((l) => l.id),
      ['l0', 'l1']
    );
  });

  it('no oculta si se actualizó hoy ni si la captura quedó incompleta', () => {
    const refreshedIds = new Set([pid(0)]);
    assert.equal(select(catalog(2, 8), { refreshedIds }).listings.length, 1);
    assert.equal(
      select(catalog(2, 8), { isBrowseComplete: false }).listings.length,
      0
    );
  });

  it('se detiene si serían demasiados a la vez', () => {
    assert.deepEqual(select(catalog(40, 30)), { listings: [], blockedCount: 40 });
  });

  it('oculta sin borrar', async () => {
    const supabase = fakeSupabase();
    const hidden = await hideListings(supabase, [{ id: 'l0' }, { id: 'l1' }]);
    assert.equal(hidden, 2);
    assert.deepEqual(supabase.writes, [
      {
        table: 'store_listings',
        payload: { is_play_anywhere: false },
        ids: ['l0', 'l1'],
      },
    ]);
  });
});

describe('tipo de llave de Supabase', () => {
  const jwt = (role) =>
    `eyJ.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.firma`;

  it('distingue llaves nuevas, antiguas y públicas', () => {
    assert.equal(describeSupabaseKey('sb_secret_abc'), 'secret');
    assert.equal(describeSupabaseKey('sb_publishable_abc'), 'publishable');
    assert.equal(describeSupabaseKey(jwt('service_role')), 'legacy_service_role');
    assert.equal(describeSupabaseKey(jwt('anon')), 'legacy_anon');
    assert.equal(describeSupabaseKey('otra-cosa'), 'unknown');
  });
});
