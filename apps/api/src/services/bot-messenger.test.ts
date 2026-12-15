import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/facebook.js', () => ({
  sendMessage: vi.fn(),
  sendUtilityMessage: vi.fn(),
}));

import { sendMessage } from '../lib/facebook.js';
import { sendBookingConfirmation } from './bot-messenger.service.js';

const tenant = {
  name: 'Salon Dorota',
  address: 'ul. Długa 1, Gdańsk',
  google_maps_link: 'https://maps.example/x',
} as any;

function bookingWith(prepNotes: string | null) {
  return {
    id: 'b1',
    slot: {
      start_time: '2026-12-20T09:00:00Z',
      end_time: '2026-12-20T10:00:00Z',
      service: { name: 'Manicure', prep_notes: prepNotes },
      staff: { name: 'Dorota' },
    },
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('sendBookingConfirmation', () => {
  it('sends ONE message with the summary and the three buttons', async () => {
    await sendBookingConfirmation('token', 'psid', bookingWith(null), tenant);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    const payload = (vi.mocked(sendMessage).mock.calls[0][2] as any).attachment.payload;
    expect(payload.template_type).toBe('button');
    expect(payload.text).toContain('Twoja wizyta została potwierdzona');
    expect(payload.text).toContain('Manicure');
    expect(payload.text).toContain('Dorota');
    expect(payload.buttons.map((b: any) => b.type)).toEqual(['web_url', 'postback', 'postback']);
    expect(payload.buttons[1].payload).toBe('RESCHEDULE_b1');
    expect(payload.buttons[2].payload).toBe('CANCEL_BOOKING_b1');
  });

  it('never asks "another treatment?" (no extra quick-reply message)', async () => {
    await sendBookingConfirmation('token', 'psid', bookingWith('Nie nakładaj kremu.'), tenant);

    const sent = vi.mocked(sendMessage).mock.calls.map((c) => c[2] as any);
    expect(sent.some((m) => 'quick_replies' in m)).toBe(false);
  });

  it('puts short prep notes into the same message', async () => {
    await sendBookingConfirmation('token', 'psid', bookingWith('Nie nakładaj kremu.'), tenant);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    const text = (vi.mocked(sendMessage).mock.calls[0][2] as any).attachment.payload.text;
    expect(text).toContain('Nie nakładaj kremu.');
  });

  it('keeps the button text within the 640-char limit and sends long prep notes whole, once', async () => {
    const longNotes = 'Ważna informacja przed wizytą. '.repeat(30).trim(); // ~900 chars

    await sendBookingConfirmation('token', 'psid', bookingWith(longNotes), tenant);

    expect(sendMessage).toHaveBeenCalledTimes(2);
    const first = (vi.mocked(sendMessage).mock.calls[0][2] as any).attachment.payload.text;
    const second = (vi.mocked(sendMessage).mock.calls[1][2] as any).text;
    expect(first.length).toBeLessThanOrEqual(640);
    expect(second).toContain(longNotes);
  });
});
