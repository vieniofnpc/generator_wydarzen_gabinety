import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../config/env.js', () => ({
  env: {
    PAYMOVE_ENV: 'sandbox',
    PAYMOVE_API_KEY: 'sk_test_x',
    PAYMOVE_PRODUCT_ID: '3359036d-8436-4525-a300-98462acd1b90',
    PAYMOVE_WEBHOOK_SECRET: 'whsec_x',
  },
}));
vi.mock('../lib/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock('./tenant.service.js', () => ({ getTenant: vi.fn() }));
vi.mock('./booking.service.js', () => ({ getBooking: vi.fn() }));
vi.mock('./bot-messenger.service.js', () => ({
  sendPaymentSuccess: vi.fn(),
  sendPaymentFailed: vi.fn(),
}));

import { supabaseAdmin } from '../lib/supabase.js';
import { getTenant } from './tenant.service.js';
import { getBooking } from './booking.service.js';
import * as messenger from './bot-messenger.service.js';
import {
  getPaymentAmountGrosze,
  isPaymentOffered,
  handlePaymentCompleted,
  handlePaymentFailed,
} from './payment.service.js';

const IBAN = 'PL61109010140000071219812874';
const tenantWith = (payments: unknown) =>
  ({
    id: 't1',
    fb_page_id: 'page1',
    fb_access_token: 'token',
    settings: { payments },
  }) as any;

/**
 * Stub for the two Supabase calls the handlers make:
 *  - select('tenant_id')...maybeSingle()  -> the booking's tenant
 *  - update(...).eq().in()/eq().select('id') -> rows actually changed (empty = no transition)
 */
function stubSupabase(updatedRows: Array<{ id: string }>) {
  const builder: any = {
    select: vi.fn(() => builder),
    update: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    maybeSingle: vi.fn(async () => ({ data: { tenant_id: 't1' } })),
    then: (resolve: (v: unknown) => void) => resolve({ data: updatedRows, error: null }),
  };
  vi.mocked(supabaseAdmin.from).mockReturnValue(builder);
  return builder;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTenant).mockResolvedValue(tenantWith({ enabled: true, iban: IBAN, holderName: 'Salon' }));
  vi.mocked(getBooking).mockResolvedValue({
    id: 'b1',
    status: 'CONFIRMED',
    customer_id: 'c1',
    customer: { psid: 'psid1' },
    slot: { start_time: '2026-12-20T09:00:00Z', service: { name: 'Manicure', price: 80 } },
  } as any);
});

describe('getPaymentAmountGrosze', () => {
  it('converts the full service price to grosze', () => {
    expect(getPaymentAmountGrosze({ price: 80 })).toBe(8000);
    expect(getPaymentAmountGrosze({ price: 12.99 })).toBe(1299);
  });

  it('returns null when the service has no price', () => {
    expect(getPaymentAmountGrosze({ price: null })).toBeNull();
    expect(getPaymentAmountGrosze({ price: 0 })).toBeNull();
  });
});

describe('isPaymentOffered', () => {
  it('requires the salon switch, a valid IBAN and a priced service', () => {
    expect(isPaymentOffered(tenantWith({ enabled: true, iban: IBAN, holderName: 'S' }), { price: 50 })).toBe(true);
    expect(isPaymentOffered(tenantWith({ enabled: false, iban: IBAN, holderName: 'S' }), { price: 50 })).toBe(false);
    expect(isPaymentOffered(tenantWith({ enabled: true, iban: 'bad', holderName: 'S' }), { price: 50 })).toBe(false);
    expect(isPaymentOffered(tenantWith({ enabled: true, iban: IBAN, holderName: 'S' }), { price: null })).toBe(false);
    expect(isPaymentOffered(tenantWith(undefined), { price: 50 })).toBe(false);
  });
});

describe('handlePaymentCompleted', () => {
  it('marks the booking paid and notifies the customer once', async () => {
    stubSupabase([{ id: 'b1' }]);

    expect(await handlePaymentCompleted('b1')).toBe(true);
    expect(messenger.sendPaymentSuccess).toHaveBeenCalledTimes(1);
  });

  it('is idempotent: a redelivered webhook sends nothing', async () => {
    stubSupabase([]); // already PAID -> the conditional update changes no row

    expect(await handlePaymentCompleted('b1')).toBe(false);
    expect(messenger.sendPaymentSuccess).not.toHaveBeenCalled();
  });

  it('does not fail the webhook when the notification cannot be sent', async () => {
    stubSupabase([{ id: 'b1' }]);
    vi.mocked(messenger.sendPaymentSuccess).mockRejectedValueOnce(new Error('FB down'));

    expect(await handlePaymentCompleted('b1')).toBe(true);
  });
});

describe('handlePaymentFailed', () => {
  it('marks a pending payment failed and tells the customer to pay at the salon', async () => {
    const builder = stubSupabase([{ id: 'b1' }]);

    expect(await handlePaymentFailed('b1')).toBe(true);
    expect(builder.eq).toHaveBeenCalledWith('payment_status', 'PENDING');
    expect(messenger.sendPaymentFailed).toHaveBeenCalledTimes(1);
  });

  it('never overwrites a paid booking (late CANCELED event)', async () => {
    stubSupabase([]); // payment_status is PAID, not PENDING -> no row changes

    expect(await handlePaymentFailed('b1')).toBe(false);
    expect(messenger.sendPaymentFailed).not.toHaveBeenCalled();
  });
});
