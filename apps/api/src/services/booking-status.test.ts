import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isValidBookingStatusTransition } from '@slotbot/shared';

// The service talks to Supabase; replace the client with a chainable stub
vi.mock('../lib/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));

import { supabaseAdmin } from '../lib/supabase.js';
import {
  markBookingNoShow,
  revertBookingNoShow,
  cancelBookingBySalon,
  cancelBooking,
} from './booking.service.js';

function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'update', 'insert', 'order', 'limit', 'lt', 'gte', 'lte']) {
    c[m] = vi.fn(() => c);
  }
  c.single = vi.fn(async () => result);
  // awaiting the chain directly (update without .single()) resolves to the same result
  c.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return c as Record<string, ReturnType<typeof vi.fn>> & { then: unknown };
}

const HOUR = 3600_000;

function booking(status: string, startOffsetMs: number) {
  const start = new Date(Date.now() + startOffsetMs);
  return {
    id: 'b1',
    tenant_id: 't1',
    customer_id: 'c1',
    slot_id: 's1',
    status,
    customer: { id: 'c1', first_name: 'Ania', psid: 'p1' },
    slot: {
      id: 's1',
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + HOUR).toISOString(),
    },
  };
}

function stubDb(row: unknown) {
  const c = chain({ data: row, error: null });
  vi.mocked(supabaseAdmin.from).mockReturnValue(c as never);
  return c;
}

describe('booking status transitions', () => {
  it('lets a confirmed booking be completed, marked as no-show or cancelled', () => {
    expect(isValidBookingStatusTransition('CONFIRMED', 'COMPLETED')).toBe(true);
    expect(isValidBookingStatusTransition('CONFIRMED', 'NO_SHOW')).toBe(true);
    expect(isValidBookingStatusTransition('CONFIRMED', 'CANCELLED')).toBe(true);
  });

  it('does not allow cancelling a finished visit', () => {
    expect(isValidBookingStatusTransition('COMPLETED', 'CANCELLED')).toBe(false);
    expect(isValidBookingStatusTransition('NO_SHOW', 'CANCELLED')).toBe(false);
  });

  it('switches between COMPLETED and NO_SHOW both ways', () => {
    expect(isValidBookingStatusTransition('COMPLETED', 'NO_SHOW')).toBe(true);
    expect(isValidBookingStatusTransition('NO_SHOW', 'COMPLETED')).toBe(true);
  });

  it('treats CANCELLED as final', () => {
    for (const to of ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] as const) {
      expect(isValidBookingStatusTransition('CANCELLED', to)).toBe(false);
    }
  });
});

describe('markBookingNoShow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a visit that has not started yet', async () => {
    const db = stubDb(booking('CONFIRMED', 2 * HOUR));
    await expect(markBookingNoShow('t1', 'b1')).rejects.toThrow('Visit has not started yet');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('rejects a cancelled booking', async () => {
    const db = stubDb(booking('CANCELLED', -2 * HOUR));
    await expect(markBookingNoShow('t1', 'b1')).rejects.toThrow('cannot be marked as no-show');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('rejects a booking that is already a no-show', async () => {
    stubDb(booking('NO_SHOW', -2 * HOUR));
    await expect(markBookingNoShow('t1', 'b1')).rejects.toThrow('already marked as no-show');
  });

  it('marks a finished (COMPLETED) booking as NO_SHOW', async () => {
    const db = stubDb(booking('COMPLETED', -2 * HOUR));
    const result = await markBookingNoShow('t1', 'b1');
    expect(result.status).toBe('NO_SHOW');
    expect(db.update).toHaveBeenCalledWith({ status: 'NO_SHOW' });
  });

  it('marks a CONFIRMED booking whose visit has started (cron has not run yet)', async () => {
    const db = stubDb(booking('CONFIRMED', -10 * 60_000));
    const result = await markBookingNoShow('t1', 'b1');
    expect(result.status).toBe('NO_SHOW');
    expect(db.update).toHaveBeenCalledWith({ status: 'NO_SHOW' });
  });
});

describe('revertBookingNoShow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a NO_SHOW booking to COMPLETED', async () => {
    const db = stubDb(booking('NO_SHOW', -2 * HOUR));
    const result = await revertBookingNoShow('t1', 'b1');
    expect(result.status).toBe('COMPLETED');
    expect(db.update).toHaveBeenCalledWith({ status: 'COMPLETED' });
  });

  it('rejects a booking that is not a no-show', async () => {
    const db = stubDb(booking('COMPLETED', -2 * HOUR));
    await expect(revertBookingNoShow('t1', 'b1')).rejects.toThrow('not marked as no-show');
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe('cancelling finished visits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['COMPLETED', 'NO_SHOW'])('salon cannot cancel a %s booking', async (status) => {
    const db = stubDb(booking(status, -2 * HOUR));
    await expect(cancelBookingBySalon('t1', 'b1')).rejects.toThrow('cannot be cancelled');
    expect(db.update).not.toHaveBeenCalled();
  });

  it.each(['COMPLETED', 'NO_SHOW'])('customer cannot cancel a %s booking', async (status) => {
    const db = stubDb(booking(status, -2 * HOUR));
    await expect(cancelBooking('t1', 'b1')).rejects.toThrow('cannot be cancelled');
    expect(db.update).not.toHaveBeenCalled();
  });

  it('keeps the dedicated message for an already cancelled booking', async () => {
    stubDb(booking('CANCELLED', 2 * HOUR));
    await expect(cancelBooking('t1', 'b1')).rejects.toThrow('already cancelled');
  });
});
