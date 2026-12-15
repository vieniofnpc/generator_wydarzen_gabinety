import { describe, it, expect } from 'vitest';
import { parsePayload } from '@slotbot/shared';

describe('parsePayload (reschedule flow)', () => {
  it('parses MANAGE_BOOKING_<id>', () => {
    expect(parsePayload('MANAGE_BOOKING_abc-123')).toEqual({ type: 'MANAGE_BOOKING', id: 'abc-123' });
  });

  it('parses RESCHEDULE_<id>', () => {
    expect(parsePayload('RESCHEDULE_abc-123')).toEqual({ type: 'RESCHEDULE', id: 'abc-123' });
  });

  it('does not confuse BOOK_MANAGE with MANAGE_BOOKING_', () => {
    expect(parsePayload('BOOK_MANAGE')).toEqual({ type: 'BOOK_MANAGE' });
  });

  it('keeps CANCEL_BOOKING_<id> working', () => {
    expect(parsePayload('CANCEL_BOOKING_x')).toEqual({ type: 'CANCEL_BOOKING', id: 'x' });
  });
});

describe('parsePayload (online payment choice)', () => {
  it('parses PAY_NOW_<slotId> and PAY_ONSITE_<slotId>', () => {
    expect(parsePayload('PAY_NOW_slot-1')).toEqual({ type: 'PAY_NOW', id: 'slot-1' });
    expect(parsePayload('PAY_ONSITE_slot-1')).toEqual({ type: 'PAY_ONSITE', id: 'slot-1' });
  });
});
