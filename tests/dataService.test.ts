import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatTimeAgo,
  isStalePrice,
  mapRowToDeal,
  type RawListingRow,
} from '../src/services/dataService';

const NOW = Date.parse('2026-12-29T12:00:00Z');

function row(overrides: Partial<RawListingRow> = {}): RawListingRow {
  return {
    id: 'l1',
    store_product_id: '9TEST0000001',
    is_game_pass: false,
    requires_game_pass_for_deal: false,
    availability_status: 'available',
    base_price: '599.00',
    current_price: '59.90',
    lowest_price: '59.90',
    game_pass_price: null,
    lowest_game_pass_price: null,
    discount_percent: 90,
    deal_ends_at: '2027-01-05T10:00:00+00:00',
    game_pass_deal_ends_at: null,
    updated_at: '2026-12-29T06:00:00+00:00',
    games: {
      title: 'Juego X',
      cover_url: null,
      publisher: null,
      release_date: null,
    },
    ...overrides,
  };
}

const deal = (overrides: Partial<RawListingRow> = {}) => {
  const mapped = mapRowToDeal(row(overrides), NOW);
  assert.ok(mapped);
  return mapped;
};

describe('ofertas', () => {
  it('muestra una oferta vigente', () => {
    const d = deal();
    assert.equal(d.currentPrice, 59.9);
    assert.equal(d.bestDiscountPercent, 90);
    assert.equal(d.isHistoricalLow, true);
    assert.equal(d.expiredDealEndedAt, null);
  });

  it('una oferta vencida vuelve al precio base', () => {
    const d = deal({ deal_ends_at: '2026-12-20T10:00:00+00:00' });
    assert.equal(d.currentPrice, 599);
    assert.equal(d.discountPercent, 0);
    assert.equal(d.bestDiscountPercent, 0);
    assert.equal(d.isHistoricalLow, false);
    assert.equal(d.dealEndsAt, null);
    assert.equal(d.expiredDealEndedAt, '2026-12-20T10:00:00+00:00');
    assert.equal(d.lowestPrice, 59.9);
    // El historial conserva el precio que sí estuvo vigente
    assert.equal(d.priceHistory[0].salePrice, 59.9);
  });

  it('arma el enlace a Xbox Store con el título y el producto', () => {
    assert.equal(
      deal().storeUrl,
      'https://www.xbox.com/es-MX/games/store/juego-x/9TEST0000001'
    );
  });

  it('una oferta sin fecha de fin sigue vigente', () => {
    assert.equal(deal({ deal_ends_at: null }).bestDiscountPercent, 90);
  });

  it('una oferta de Game Pass vencida desaparece sin afectar el precio público', () => {
    const d = deal({
      current_price: 599,
      discount_percent: 0,
      deal_ends_at: null,
      game_pass_price: 299,
      lowest_game_pass_price: 299,
      requires_game_pass_for_deal: true,
      game_pass_deal_ends_at: '2026-12-28T10:00:00+00:00',
    });
    assert.equal(d.hasExclusiveGamePassDeal, false);
    assert.equal(d.gamePassPrice, null);
    assert.equal(d.requiresGamePassForDeal, false);
    assert.equal(d.currentPrice, 599);
    assert.equal(d.lowestGamePassPrice, 299);
  });

  it('conserva la oferta de Game Pass vigente cuando vence la pública', () => {
    const d = deal({
      current_price: 449,
      discount_percent: 25,
      deal_ends_at: '2026-12-28T10:00:00+00:00',
      game_pass_price: 299.5,
      game_pass_deal_ends_at: '2027-01-05T10:00:00+00:00',
    });
    assert.equal(d.currentPrice, 599);
    assert.equal(d.gamePassPrice, 299.5);
    assert.equal(d.bestDiscountPercent, 50);
  });
});

describe('antigüedad del precio', () => {
  it('avisa solo después de 48 horas', () => {
    assert.equal(isStalePrice('2026-12-28T04:00:00Z', NOW), false);
    assert.equal(isStalePrice('2026-12-26T04:00:00Z', NOW), true);
    assert.equal(isStalePrice(null, NOW), false);
  });

  it('se lee en español', () => {
    assert.equal(formatTimeAgo('2026-12-29T07:00:00Z', NOW), 'hace 5 horas');
    assert.equal(formatTimeAgo('2026-12-26T11:00:00Z', NOW), 'hace 3 días');
    assert.equal(formatTimeAgo('2026-12-29T11:59:50Z', NOW), 'hace 1 minuto');
  });
});
