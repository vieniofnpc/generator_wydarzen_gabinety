import { describe, it, expect } from 'vitest';
import { VALID_STATE_TRANSITIONS, isValidStateTransition } from '@slotbot/shared';

// transitionState() silently ignores a rejected transition and, with it, does not save
// selected_service_id. BOOK_START can arrive from any state (persistent menu,
// "Kolejny zabieg"), so every state must be able to start a booking.
describe('bot state transitions', () => {
  const allStates = Object.keys(VALID_STATE_TRANSITIONS);

  it.each(['NEW', 'WELCOME', 'BOOKED', 'MANAGE_MENU', 'CANCELLED', 'SELECT_SLOT', 'SELECT_STAFF'])(
    'allows starting a booking (SELECT_SERVICE) from %s',
    (from) => {
      expect(isValidStateTransition(from as never, 'SELECT_SERVICE')).toBe(true);
    }
  );

  it('lets the customer reach SELECT_SERVICE from every defined state', () => {
    for (const start of allStates) {
      const seen = new Set<string>([start]);
      const queue = [start];
      while (queue.length) {
        const state = queue.shift()!;
        for (const next of VALID_STATE_TRANSITIONS[state] ?? []) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.has('SELECT_SERVICE'), `no path from ${start} to SELECT_SERVICE`).toBe(true);
    }
  });

  it('keeps the happy path SELECT_SERVICE -> SELECT_STAFF -> SELECT_SLOT', () => {
    expect(isValidStateTransition('SELECT_SERVICE' as never, 'SELECT_STAFF' as never)).toBe(true);
    expect(isValidStateTransition('SELECT_STAFF' as never, 'SELECT_SLOT' as never)).toBe(true);
    expect(isValidStateTransition('SELECT_SERVICE' as never, 'SELECT_SLOT' as never)).toBe(true);
  });
});
