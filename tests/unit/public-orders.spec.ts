import { describe, expect, it } from 'vitest';
import {
  currencyMatches,
  normalizeStorefrontOrder,
  toMatchedOrderLine,
  toUnmatchedOrderLine,
  type StorefrontItem,
} from '~~/server/utils/public-orders';

/**
 * Contract tests for website checkout intake (roadmap B9).
 *
 * The payload comes from a different codebase, so this module is the only place
 * that can guarantee what Stockflow is willing to accept. Two tests here are
 * security tests, not convenience tests:
 *
 *   • `channel` must be ignored — honouring it would unlock the manual
 *     price-override path.
 *   • a matched line must never carry the website's price.
 */

function payload(overrides: Record<string, unknown> = {}) {
  return {
    external_id: 'ps_1736250000_ab12',
    channel: 'website',
    payment_provider: 'paystack',
    payment_reference: 'PSK_9dk2mf1',
    payment_status: 'pending',
    currency: 'NGN',
    subtotal: 145000,
    shipping_total: 0,
    total: 145000,
    customer: {
      external_id: 'cust_5512',
      name: 'Amaka Obi',
      email: 'amaka@example.com',
      phone: '+2348012345678',
    },
    delivery_address: {
      line1: '12 Awolowo Road',
      city: 'Ikoyi',
      state: 'Lagos',
      country: 'NG',
      postal_code: '101233',
    },
    items: [
      {
        external_id: 'ps_live_99321',
        sku: 'AD-2201-L',
        name: 'Ankara Wrap Maxi Dress',
        variant: 'L',
        quantity: 2,
        unit_price: 50000,
        line_total: 100000,
      },
    ],
    notes: 'Please call before delivery',
    ...overrides,
  };
}

function item(overrides: Partial<StorefrontItem> = {}): StorefrontItem {
  return {
    externalId: 'ps_live_99321',
    sku: 'AD-2201-L',
    name: 'Ankara Wrap Maxi Dress',
    variant: 'L',
    quantity: 2,
    unitPrice: 50000,
    ...overrides,
  };
}

function statusOf(callback: () => unknown): number | undefined {
  try {
    callback();
  } catch (error) {
    return (error as { statusCode?: number }).statusCode;
  }

  return undefined;
}

describe('normalizeStorefrontOrder — accepted payload', () => {
  it('translates the §2.3 payload into the internal shape', () => {
    const order = normalizeStorefrontOrder(payload());

    expect(order).toEqual({
      externalId: 'ps_1736250000_ab12',
      currency: 'NGN',
      paymentProvider: 'paystack',
      paymentReference: 'PSK_9dk2mf1',
      customer: {
        externalId: 'cust_5512',
        name: 'Amaka Obi',
        email: 'amaka@example.com',
        phone: '+2348012345678',
      },
      address: {
        line1: '12 Awolowo Road',
        line2: null,
        city: 'Ikoyi',
        state: 'Lagos',
        country: 'NG',
        postcode: '101233',
      },
      items: [
        {
          externalId: 'ps_live_99321',
          sku: 'AD-2201-L',
          name: 'Ankara Wrap Maxi Dress',
          variant: 'L',
          quantity: 2,
          unitPrice: 50000,
        },
      ],
      shippingTotal: 0,
      claimedSubtotal: 145000,
      claimedTotal: 145000,
      notes: 'Please call before delivery',
    });
  });

  it('drops the payload channel so it can never select the manual path', () => {
    const order = normalizeStorefrontOrder(payload({ channel: 'manual' }));

    expect(Object.keys(order)).not.toContain('channel');
  });

  it('accepts a checkout with no delivery address and no notes', () => {
    const order = normalizeStorefrontOrder(
      payload({ delivery_address: undefined, notes: undefined })
    );

    expect(order.address).toBeNull();
    expect(order.notes).toBeNull();
  });

  it('defaults shipping to zero and treats a missing total as "do not check"', () => {
    const order = normalizeStorefrontOrder(
      payload({ shipping_total: undefined, total: undefined })
    );

    expect(order.shippingTotal).toBe(0);
    expect(order.claimedTotal).toBeNull();
  });
});

describe('normalizeStorefrontOrder — rejection', () => {
  it.each([
    ['missing external_id', { external_id: '' }],
    ['empty cart', { items: [] }],
    ['quantity of zero', { items: [{ sku: 'A', quantity: 0 }] }],
    ['negative unit price', { items: [{ sku: 'A', quantity: 1, unit_price: -1 }] }],
    ['negative shipping', { shipping_total: -5 }],
    ['customer with no name', { customer: { email: 'a@b.c' } }],
    ['customer with no contact', { customer: { name: 'No Contact' } }],
    ['partial address', { delivery_address: { line1: '12 Awolowo Road' } }],
  ])('rejects %s with 400', (_label, overrides) => {
    expect(statusOf(() => normalizeStorefrontOrder(payload(overrides)))).toBe(400);
  });

  it('refuses a caller that declares its own payment settled', () => {
    const status = statusOf(() =>
      normalizeStorefrontOrder(payload({ payment_status: 'paid' }))
    );

    expect(status).toBe(400);
  });

  it('refuses a non-object body', () => {
    expect(statusOf(() => normalizeStorefrontOrder(null))).toBe(400);
    expect(statusOf(() => normalizeStorefrontOrder('nope'))).toBe(400);
    expect(statusOf(() => normalizeStorefrontOrder([]))).toBe(400);
  });

  it('refuses an item with neither a sku nor a name', () => {
    expect(
      statusOf(() => normalizeStorefrontOrder(payload({ items: [{ quantity: 1 }] })))
    ).toBe(400);
  });
});

describe('currencyMatches', () => {
  it('compares case-insensitively and ignores an absent value', () => {
    expect(currencyMatches('ngn', 'NGN')).toBe(true);
    expect(currencyMatches('NGN', 'NGN')).toBe(true);
    expect(currencyMatches(null, 'NGN')).toBe(true);
    expect(currencyMatches('NGN', undefined)).toBe(true);
    expect(currencyMatches('USD', 'NGN')).toBe(false);
  });
});

describe('order lines', () => {
  it('never carries the website price on a matched line', () => {
    const line = toMatchedOrderLine(item(), 'prod_1', 'var_1');

    expect(line).toEqual({
      productId: 'prod_1',
      variantId: 'var_1',
      quantity: 2,
    });
    expect('unitPrice' in line).toBe(false);
  });

  it('keeps the price the customer was shown on an unresolved line', () => {
    const line = toUnmatchedOrderLine(item({ sku: 'GONE-1' }));

    expect(line).toEqual({
      productId: '',
      variantId: null,
      sku: 'GONE-1',
      name: 'Ankara Wrap Maxi Dress',
      variantName: 'L',
      quantity: 2,
      unitPrice: 50000,
    });
  });
});
