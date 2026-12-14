// =============================================================================
// Bot Messenger Service
// Handles sending formatted messages to Messenger
// =============================================================================

import { sendMessage, sendUtilityMessage, type UtilityTemplate } from '../lib/facebook.js';
import {
  formatSlotForMessenger,
  getZonedDateParts,
  getZonedDateString,
  addDaysToDateString,
  generateGoogleCalendarUrl,
  MAX_ACTIVE_BOOKINGS,
  MESSENGER_WINDOW_HOURS,
} from '@slotbot/shared';
import type {
  MessageContent,
  QuickReply,
  Service,
  Slot,
  Staff,
  BookingWithDetails,
  Tenant,
} from '@slotbot/shared';

/**
 * Sends welcome message with menu
 */
export async function sendWelcome(
  accessToken: string,
  psid: string,
  firstName: string
): Promise<void> {
  const message: MessageContent = {
    text: `Hej ${firstName}! 👋\nCo chcesz zrobić?`,
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zarezerwuj wizytę',
        payload: 'BOOK_START',
      },
      {
        content_type: 'text',
        title: '📋 Moje wizyty',
        payload: 'BOOK_MANAGE',
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends service selection message
 */
export async function sendServiceSelection(
  accessToken: string,
  psid: string,
  services: Service[],
  showPrices: boolean
): Promise<void> {
  const quickReplies: QuickReply[] = services.slice(0, 10).map((service) => {
    let title = service.name;
    if (showPrices && service.show_price && service.price) {
      title += ` (${service.price} zł)`;
    }
    // Truncate to 20 chars (FB limit)
    if (title.length > 20) {
      title = title.substring(0, 17) + '...';
    }
    return {
      content_type: 'text',
      title,
      payload: `SERVICE_${service.id}`,
    };
  });

  // Add back button
  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: 'BACK_TO_MENU',
  });

  const message: MessageContent = {
    text: 'Wybierz zabieg: 💅',
    quick_replies: quickReplies,
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends staff selection message (only used when a service has more than
 * one qualified staff member — otherwise the step is silently skipped)
 */
export async function sendStaffSelection(
  accessToken: string,
  psid: string,
  staff: Staff[]
): Promise<void> {
  const quickReplies: QuickReply[] = staff.slice(0, 9).map((s) => {
    let title = s.name;
    if (title.length > 20) {
      title = title.substring(0, 17) + '...';
    }
    return {
      content_type: 'text',
      title,
      payload: `STAFF_${s.id}`,
    };
  });

  quickReplies.push({
    content_type: 'text',
    title: 'Nie mam preferencji',
    payload: 'STAFF_ANY',
  });

  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: 'BOOK_START',
  });

  const message: MessageContent = {
    text: 'Kto ma wykonać zabieg? 💇‍♀️',
    quick_replies: quickReplies,
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends slot selection message
 */
export async function sendSlotSelection(
  accessToken: string,
  psid: string,
  slots: Slot[],
  hasMore: boolean,
  // When there are no slots: lets the customer join the waitlist for this service
  noSlots?: { serviceId: string; phone: string | null }
): Promise<void> {
  if (slots.length === 0) {
    if (noSlots) {
      await sendNoSlots(accessToken, psid, noSlots.serviceId, noSlots.phone);
      return;
    }
    await sendMessage(accessToken, psid, {
      text: 'Niestety nie ma dostępnych terminów dla tego zabiegu 😔\nSpróbuj wybrać inny zabieg.',
      quick_replies: [
        {
          content_type: 'text',
          title: '◀️ Zmień zabieg',
          payload: 'BOOK_START',
        },
      ],
    });
    return;
  }

  // Build numbered list
  const slotList = slots
    .map((slot, index) => `${index + 1}. ${formatSlotForMessenger(slot.start_time)}`)
    .join('\n');

  const quickReplies: QuickReply[] = slots.map((slot, index) => ({
    content_type: 'text',
    title: `${index + 1}`,
    payload: `SLOT_${slot.id}`,
  }));

  // Add "more" button if there are more slots
  if (hasMore) {
    quickReplies.push({
      content_type: 'text',
      title: 'więcej →',
      payload: 'MORE_SLOTS',
    });
  }

  // Add back button
  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: 'BOOK_START',
  });

  const message: MessageContent = {
    text: `Dostępne terminy:\n\n${slotList}`,
    quick_replies: quickReplies,
  };

  await sendMessage(accessToken, psid, message);
}

// -----------------------------------------------------------------------------
// Day -> hour selection
// -----------------------------------------------------------------------------

const WEEKDAY_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So'];
const WEEKDAY_FULL = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];

/** Quick replies allow at most 13 buttons; we reserve room for "more" and "back" */
export const DAYS_PER_PAGE = 10;
export const HOURS_PER_PAGE = 10;

/** Extras for the day/hour pickers: intro line, proactive (UPDATE) sending, custom "back" target */
export interface PickerOptions {
  headline?: string;
  messagingType?: 'RESPONSE' | 'UPDATE';
  backPayload?: string;
}

function dateStringParts(dateStr: string): { day: number; month: number; weekday: number } {
  // Noon avoids any DST edge when converting the plain date back to a weekday
  const parts = getZonedDateParts(new Date(`${dateStr}T12:00:00Z`), 'UTC');
  return { day: parts.day, month: parts.month, weekday: parts.weekday };
}

function dayLabel(dateStr: string): string {
  const { day, month, weekday } = dateStringParts(dateStr);
  const today = getZonedDateString();
  if (dateStr === today) return `Dziś ${day}.${String(month).padStart(2, '0')}`;
  if (dateStr === addDaysToDateString(today, 1)) return `Jutro ${day}.${String(month).padStart(2, '0')}`;
  return `${WEEKDAY_SHORT[weekday]} ${day}.${String(month).padStart(2, '0')}`;
}

function dayLine(dateStr: string, count: number): string {
  const { day, month, weekday } = dateStringParts(dateStr);
  const today = getZonedDateString();
  const prefix =
    dateStr === today ? 'dziś' : dateStr === addDaysToDateString(today, 1) ? 'jutro' : WEEKDAY_FULL[weekday];
  const form = count === 1 ? 'termin' : count >= 2 && count <= 4 ? 'terminy' : 'terminów';
  return `• ${prefix} ${day}.${String(month).padStart(2, '0')} — ${count} ${form}`;
}

/**
 * Step 1: pick a day. `days` = every date with free slots (sorted), page = offset.
 */
export async function sendDaySelection(
  accessToken: string,
  psid: string,
  days: Array<{ date: string; count: number }>,
  offset: number,
  // When there are no slots: lets the customer join the waitlist for this service
  noSlots?: { serviceId: string; phone: string | null },
  opts: PickerOptions = {}
): Promise<void> {
  if (days.length === 0) {
    if (noSlots) {
      await sendNoSlots(accessToken, psid, noSlots.serviceId, noSlots.phone);
      return;
    }
    await sendMessage(accessToken, psid, {
      text: 'Niestety nie ma dostępnych terminów dla tego zabiegu 😔\nSpróbuj wybrać inny zabieg.',
      quick_replies: [{ content_type: 'text', title: '◀️ Zmień zabieg', payload: 'BOOK_START' }],
    });
    return;
  }

  const page = days.slice(offset, offset + DAYS_PER_PAGE);
  const hasMore = offset + DAYS_PER_PAGE < days.length;

  const quickReplies: QuickReply[] = page.map((d) => ({
    content_type: 'text',
    title: dayLabel(d.date),
    payload: `DATE_${d.date}`,
  }));
  if (hasMore) {
    quickReplies.push({
      content_type: 'text',
      title: 'Późniejsze dni →',
      payload: `DAYS_${offset + DAYS_PER_PAGE}`,
    });
  }
  if (offset > 0) {
    quickReplies.push({
      content_type: 'text',
      title: '← Wcześniejsze',
      payload: `DAYS_${Math.max(0, offset - DAYS_PER_PAGE)}`,
    });
  }
  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: opts.backPayload ?? 'BOOK_START',
  });

  await sendMessage(
    accessToken,
    psid,
    {
      text: `${opts.headline ? `${opts.headline}\n\n` : ''}📅 Wybierz dzień:\n\n${page.map((d) => dayLine(d.date, d.count)).join('\n')}`,
      quick_replies: quickReplies,
    },
    opts.messagingType ?? 'RESPONSE'
  );
}

/**
 * Step 2: pick an hour on the chosen day.
 */
export async function sendHourSelection(
  accessToken: string,
  psid: string,
  date: string,
  slots: Slot[],
  offset: number,
  opts: PickerOptions = {}
): Promise<void> {
  const { day, month, weekday } = dateStringParts(date);
  const heading = `${WEEKDAY_FULL[weekday]} ${day}.${String(month).padStart(2, '0')}`;

  const page = slots.slice(offset, offset + HOURS_PER_PAGE);
  const hasMore = offset + HOURS_PER_PAGE < slots.length;

  const quickReplies: QuickReply[] = page.map((slot) => {
    const t = getZonedDateParts(new Date(slot.start_time));
    return {
      content_type: 'text',
      title: `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`,
      payload: `SLOT_${slot.id}`,
    };
  });
  if (hasMore) {
    quickReplies.push({
      content_type: 'text',
      title: 'Późniejsze →',
      payload: `DATE_${date}_${offset + HOURS_PER_PAGE}`,
    });
  }
  if (offset > 0) {
    quickReplies.push({
      content_type: 'text',
      title: '← Wcześniejsze',
      payload: `DATE_${date}_${Math.max(0, offset - HOURS_PER_PAGE)}`,
    });
  }
  quickReplies.push({ content_type: 'text', title: '📅 Inny dzień', payload: 'DAYS_0' });

  await sendMessage(
    accessToken,
    psid,
    {
      text: `${opts.headline ? `${opts.headline}\n\n` : ''}🕐 Wybierz godzinę — ${heading}:`,
      quick_replies: quickReplies,
    },
    opts.messagingType ?? 'RESPONSE'
  );
}

/**
 * "Wykonuje: <pracownica>" line (empty when the slot has no staff member)
 */
function staffLine(booking: BookingWithDetails): string {
  const name = booking.slot.staff?.name;
  return name ? `👩 Wykonuje: ${name}\n` : '';
}

/**
 * "Przed wizytą" block with the service's prep notes (empty when the salon set none)
 */
function prepNotesBlock(service: { prep_notes?: string | null }): string {
  const notes = service.prep_notes?.trim();
  return notes ? `\n📝 Przed wizytą:\n${notes}\n` : '';
}

/**
 * Sends booking confirmation card
 */
export async function sendBookingConfirmation(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  tenant: Tenant
): Promise<void> {
  const calendarUrl = generateGoogleCalendarUrl({
    title: `${booking.slot.service.name} - ${tenant.name}`,
    description: `Wizyta w ${tenant.name}`,
    location: tenant.address ?? '',
    startTime: new Date(booking.slot.start_time),
    endTime: new Date(booking.slot.end_time),
  });

  // Send text confirmation first
  const confirmationText = `Super! Twoja wizyta została potwierdzona ✨\n\n` +
    `📍 ${tenant.name}\n` +
    `💅 ${booking.slot.service.name}\n` +
    staffLine(booking) +
    `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n` +
    (tenant.address ? `📍 ${tenant.address}\n` : '') +
    (tenant.google_maps_link ? `🗺️ ${tenant.google_maps_link}\n` : '') +
    prepNotesBlock(booking.slot.service);

  await sendMessage(accessToken, psid, { text: confirmationText });

  // Send card with buttons
  const cardMessage: MessageContent = {
    attachment: {
      type: 'template',
      payload: {
        template_type: 'generic',
        elements: [
          {
            title: 'Potwierdzenie wizyty ✨',
            subtitle: `${booking.slot.service.name} | ${formatSlotForMessenger(booking.slot.start_time)}`,
            buttons: [
              {
                type: 'web_url',
                url: calendarUrl,
                title: '📆 Dodaj do kalendarza',
              },
              {
                type: 'postback',
                title: '🔄 Zmień termin',
                payload: `RESCHEDULE_${booking.id}`,
              },
              {
                type: 'postback',
                title: '❌ Odwołaj',
                payload: `CANCEL_BOOKING_${booking.id}`,
              },
            ],
          },
        ],
      },
    },
  };

  await sendMessage(accessToken, psid, cardMessage);

  // Offer another booking
  await sendMessage(accessToken, psid, {
    text: 'Chcesz zarezerwować kolejny zabieg? 💅',
    quick_replies: [
      { content_type: 'text', title: '💅 Kolejny zabieg', payload: 'BOOK_START' },
      { content_type: 'text', title: '👌 To wszystko', payload: 'BOOK_DONE' },
    ],
  });
}

/**
 * Sends goodbye after the customer declined another booking
 */
export async function sendBookingDone(accessToken: string, psid: string): Promise<void> {
  await sendMessage(accessToken, psid, {
    text: 'Dziękujemy i do zobaczenia! ✨ Gdybyś czegoś potrzebowała, wybierz opcję poniżej.',
    quick_replies: [
      { content_type: 'text', title: '📋 Moje wizyty', payload: 'BOOK_MANAGE' },
      { content_type: 'text', title: '◀️ Menu', payload: 'BACK_TO_MENU' },
    ],
  });
}

/**
 * Sends "my bookings" list
 */
export async function sendMyBookings(
  accessToken: string,
  psid: string,
  bookings: BookingWithDetails[]
): Promise<void> {
  if (bookings.length === 0) {
    await sendMessage(accessToken, psid, {
      text: 'Nie masz żadnych nadchodzących wizyt 📅',
      quick_replies: [
        {
          content_type: 'text',
          title: '📅 Zarezerwuj wizytę',
          payload: 'BOOK_START',
        },
      ],
    });
    return;
  }

  const bookingsList = bookings
    .map(
      (b, index) =>
        `${index + 1}. ${b.slot.service.name} - ${formatSlotForMessenger(b.slot.start_time)}`
    )
    .join('\n');

  const quickReplies: QuickReply[] = bookings.map((b, index) => ({
    content_type: 'text',
    title: `${index + 1}`,
    payload: `MANAGE_BOOKING_${b.id}`,
  }));

  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: 'BACK_TO_MENU',
  });

  const message: MessageContent = {
    text: `Twoje nadchodzące wizyty:\n\n${bookingsList}\n\nKtórą chcesz zmienić lub odwołać?`,
    quick_replies: quickReplies,
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends cancellation confirmation
 */
export async function sendCancellationConfirmation(
  accessToken: string,
  psid: string,
  serviceName: string,
  slotTime: string
): Promise<void> {
  const message: MessageContent = {
    text: `Twoja wizyta została odwołana:\n\n❌ ${serviceName}\n📅 ${formatSlotForMessenger(slotTime)}\n\nZapraszamy ponownie! 🙏`,
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zarezerwuj wizytę',
        payload: 'BOOK_START',
      },
      {
        content_type: 'text',
        title: '◀️ Menu',
        payload: 'BACK_TO_MENU',
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * One booking picked from "Moje wizyty": change the date or cancel
 */
export async function sendBookingOptions(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails
): Promise<void> {
  await sendMessage(accessToken, psid, {
    text:
      `💅 ${booking.slot.service.name}\n${staffLine(booking)}📅 ${formatSlotForMessenger(booking.slot.start_time)}\n\n` +
      'Co chcesz zrobić z tą wizytą?',
    quick_replies: [
      { content_type: 'text', title: '🔄 Zmień termin', payload: `RESCHEDULE_${booking.id}` },
      { content_type: 'text', title: '❌ Odwołaj', payload: `CANCEL_BOOKING_${booking.id}` },
      { content_type: 'text', title: '◀️ Wróć', payload: 'BOOK_MANAGE' },
    ],
  });
}

/**
 * Headline for the day/hour pickers while rescheduling
 */
export function rescheduleHeadline(booking: BookingWithDetails): string {
  return (
    `🔄 Zmiana terminu: ${booking.slot.service.name}\n` +
    `Obecny termin: ${formatSlotForMessenger(booking.slot.start_time)}`
  );
}

/**
 * Nothing else is free for this booking's service/staff: keep the visit or cancel it
 */
export async function sendRescheduleNoSlots(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  phone: string | null
): Promise<void> {
  await sendMessage(accessToken, psid, {
    text:
      'Niestety nie ma teraz innych wolnych terminów na ten zabieg 😔\n' +
      `Twoja wizyta (${formatSlotForMessenger(booking.slot.start_time)}) pozostaje bez zmian.` +
      phoneLine(phone),
    quick_replies: [
      { content_type: 'text', title: '❌ Odwołaj wizytę', payload: `CANCEL_BOOKING_${booking.id}` },
      { content_type: 'text', title: '◀️ Wróć', payload: 'BOOK_MANAGE' },
    ],
  });
}

/**
 * Confirms a moved booking (old -> new time)
 */
export async function sendRescheduleConfirmation(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  previousStartTime: string,
  tenant: Tenant
): Promise<void> {
  const calendarUrl = generateGoogleCalendarUrl({
    title: `${booking.slot.service.name} - ${tenant.name}`,
    description: `Wizyta w ${tenant.name}`,
    location: tenant.address ?? '',
    startTime: new Date(booking.slot.start_time),
    endTime: new Date(booking.slot.end_time),
  });

  await sendMessage(accessToken, psid, {
    text:
      'Termin wizyty został zmieniony ✨\n\n' +
      `💅 ${booking.slot.service.name}\n` +
      staffLine(booking) +
      `❌ było: ${formatSlotForMessenger(previousStartTime)}\n` +
      `✅ jest: ${formatSlotForMessenger(booking.slot.start_time)}\n` +
      (tenant.address ? `📍 ${tenant.address}\n` : '') +
      (tenant.google_maps_link ? `🗺️ ${tenant.google_maps_link}\n` : ''),
  });

  await sendMessage(accessToken, psid, {
    attachment: {
      type: 'template',
      payload: {
        template_type: 'generic',
        elements: [
          {
            title: 'Nowy termin wizyty ✨',
            subtitle: `${booking.slot.service.name} | ${formatSlotForMessenger(booking.slot.start_time)}`,
            buttons: [
              { type: 'web_url', url: calendarUrl, title: '📆 Dodaj do kalendarza' },
              { type: 'postback', title: '🔄 Zmień termin', payload: `RESCHEDULE_${booking.id}` },
              { type: 'postback', title: '❌ Odwołaj', payload: `CANCEL_BOOKING_${booking.id}` },
            ],
          },
        ],
      },
    },
  });
}

/**
 * Sends "slot taken" message
 */
export async function sendSlotTaken(
  accessToken: string,
  psid: string,
  // While rescheduling, "retry" must keep the booking being moved
  retryPayload = 'BOOK_START'
): Promise<void> {
  const message: MessageContent = {
    text: 'Ups! Ten termin został właśnie zajęty 😔\nWybierz inny termin:',
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zobacz terminy',
        payload: retryPayload,
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends "lock expired" message
 */
export async function sendLockExpired(
  accessToken: string,
  psid: string
): Promise<void> {
  const message: MessageContent = {
    text: 'Twój termin wygasł (minęło 10 minut) ⏰\nZarezerwuj ponownie:',
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zarezerwuj wizytę',
        payload: 'BOOK_START',
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends max bookings reached message
 */
export async function sendMaxBookingsReached(
  accessToken: string,
  psid: string
): Promise<void> {
  const message: MessageContent = {
    text: `Masz już maksymalną liczbę aktywnych rezerwacji (${MAX_ACTIVE_BOOKINGS}) 📋\n\nOdwołaj jedną wizytę, żeby zarezerwować nową.`,
    quick_replies: [
      {
        content_type: 'text',
        title: '📋 Moje wizyty',
        payload: 'BOOK_MANAGE',
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

/**
 * Sends fallback message (when user types text instead of using buttons)
 */
export async function sendFallback(
  accessToken: string,
  psid: string
): Promise<void> {
  const message: MessageContent = {
    text: 'Hej! Użyj przycisków poniżej ⬇️',
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zarezerwuj wizytę',
        payload: 'BOOK_START',
      },
      {
        content_type: 'text',
        title: '📋 Moje wizyty',
        payload: 'BOOK_MANAGE',
      },
    ],
  };

  await sendMessage(accessToken, psid, message);
}

// -----------------------------------------------------------------------------
// Proactive notifications (reminders, cancellations)
// Inside the 24h window: plain UPDATE message. Outside: Utility template
// (message tags like CONFIRMED_EVENT_UPDATE are no longer accepted by Meta).
// -----------------------------------------------------------------------------

/** Safety margin so a message is not sent right at the window's edge */
const WINDOW_SAFETY_MINUTES = 30;

function isInsideStandardWindow(lastMessageAt?: string | null): boolean {
  if (!lastMessageAt) return false;
  const last = new Date(lastMessageAt).getTime();
  if (Number.isNaN(last)) return false;
  const limit = last + MESSENGER_WINDOW_HOURS * 3600_000 - WINDOW_SAFETY_MINUTES * 60_000;
  return Date.now() < limit;
}

const REMINDER_TEMPLATE: UtilityTemplate = {
  name: 'slotbot_reminder_pl',
  language: 'pl',
  body:
    'Przypomnienie o wizycie: {{1}}, usługa: {{2}}, termin: {{3}}. ' +
    'Adres: {{4}}. Do zobaczenia!',
  examples: ['Salon Anna', 'Manicure hybrydowy', 'jutro, 10:00', 'ul. Długa 5, Gdańsk'],
};

const CANCELLATION_TEMPLATE: UtilityTemplate = {
  name: 'slotbot_cancellation_pl',
  language: 'pl',
  body:
    'Informacja o wizycie: {{1}} odwołał(a) Twoją wizytę ({{2}}, {{3}}). ' +
    'Powód: {{4}}. Skontaktuj się z salonem lub umów nowy termin.',
  examples: ['Salon Anna', 'Manicure hybrydowy', 'jutro, 10:00', 'choroba'],
};

/** Template parameters must be single-line without newlines/tabs */
function param(value: string | null | undefined, fallback = '-'): string {
  const v = (value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  return v || fallback;
}

/**
 * Sends reminder message. Throws when it cannot be delivered.
 */
export async function sendReminder(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  tenant: Tenant
): Promise<void> {
  if (isInsideStandardWindow(booking.customer.last_message_at)) {
    const message: MessageContent = {
      text: `Przypominamy o wizycie! 💅\n\n` +
        `📍 ${tenant.name}\n` +
        `💅 ${booking.slot.service.name}\n` +
        staffLine(booking) +
        `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n` +
        (tenant.address ? `📍 ${tenant.address}\n` : '') +
        prepNotesBlock(booking.slot.service) +
        `\nDo zobaczenia! ✨`,
    };
    await sendMessage(accessToken, psid, message, 'UPDATE');
    return;
  }

  await sendUtilityMessage(accessToken, psid, REMINDER_TEMPLATE, [
    param(tenant.name),
    param(booking.slot.service.name),
    param(formatSlotForMessenger(booking.slot.start_time)),
    param(tenant.address, 'zgodnie z danymi salonu'),
  ]);
}

/**
 * Sends cancellation by salon notification. Throws when it cannot be delivered.
 */
export async function sendSalonCancellation(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  tenant: Tenant,
  reason?: string
): Promise<void> {
  if (isInsideStandardWindow(booking.customer.last_message_at)) {
    let text = `Cześć ${booking.customer.first_name}!\n\n` +
      `Niestety musimy odwołać Twoją wizytę:\n\n` +
      `💅 ${booking.slot.service.name}\n` +
      `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n\n`;

    if (reason) {
      text += `Powód: ${reason}\n\n`;
    }

    text += `Przepraszamy! 🙏`;

    const message: MessageContent = {
      text,
      quick_replies: [
        {
          content_type: 'text',
          title: '📅 Nowy termin',
          payload: 'BOOK_START',
        },
      ],
    };
    await sendMessage(accessToken, psid, message, 'UPDATE');
    return;
  }

  await sendUtilityMessage(accessToken, psid, CANCELLATION_TEMPLATE, [
    param(tenant.name),
    param(booking.slot.service.name),
    param(formatSlotForMessenger(booking.slot.start_time)),
    param(reason, 'brak podanego powodu'),
  ]);
}

// -----------------------------------------------------------------------------
// Waitlist ("Powiadom mnie o wolnych terminach")
// -----------------------------------------------------------------------------

const WINDOW_TIMEZONE = 'Europe/Warsaw';

function formatWindowEnd(date: Date): string {
  const parts = new Intl.DateTimeFormat('pl-PL', {
    timeZone: WINDOW_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}.${get('month')} o ${get('hour')}:${get('minute')}`;
}

function phoneLine(phone: string | null | undefined): string {
  return phone ? `\n📞 Możesz też zadzwonić: ${phone}` : '';
}

/**
 * No active services at all: offer the general waitlist (+ phone if set)
 */
export async function sendNoServices(
  accessToken: string,
  psid: string,
  phone: string | null
): Promise<void> {
  const text = phone
    ? 'Obecnie nie ma wolnych terminów do rezerwacji online 😔\n\nMożesz zapisać się na powiadomienie o wolnych terminach albo zadzwonić do nas.' + phoneLine(phone)
    : 'Obecnie nie ma wolnych terminów do rezerwacji online 😔\n\nMożesz zapisać się na powiadomienie o wolnych terminach.';

  await sendMessage(accessToken, psid, {
    text,
    quick_replies: [
      { content_type: 'text', title: '🔔 Powiadom mnie', payload: 'WAITLIST_JOIN_ANY' },
      { content_type: 'text', title: '◀️ Wróć', payload: 'BACK_TO_MENU' },
    ],
  });
}

/**
 * No free slots for the chosen service: offer waitlist for this service (+ phone if set)
 */
export async function sendNoSlots(
  accessToken: string,
  psid: string,
  serviceId: string,
  phone: string | null
): Promise<void> {
  const text = phone
    ? 'Niestety nie ma teraz wolnych terminów dla tego zabiegu 😔\n\nMożesz zapisać się na powiadomienie o wolnych terminach albo zadzwonić do nas.' + phoneLine(phone)
    : 'Niestety nie ma teraz wolnych terminów dla tego zabiegu 😔\n\nMożesz zapisać się na powiadomienie o wolnych terminach.';

  await sendMessage(accessToken, psid, {
    text,
    quick_replies: [
      { content_type: 'text', title: '🔔 Powiadom mnie', payload: `WAITLIST_JOIN_${serviceId}` },
      { content_type: 'text', title: '◀️ Zmień zabieg', payload: 'BOOK_START' },
    ],
  });
}

/**
 * Confirms waitlist signup and explains the 24h Messenger limit
 */
export async function sendWaitlistJoined(
  accessToken: string,
  psid: string,
  windowEnd: Date,
  phone: string | null
): Promise<void> {
  const text =
    'Zapisano Cię na powiadomienie o wolnych terminach 🔔\n\n' +
    '⏰ Ważne: Messenger pozwala nam napisać do Ciebie pierwszym tylko przez 24 godziny od Twojej ostatniej wiadomości. ' +
    `Jeśli do ${formatWindowEnd(windowEnd)} pojawi się wolny termin, damy Ci znać.\n\n` +
    'Jeśli do tego czasu nic się nie pojawi, przypomnimy Ci przed końcem okienka. Wtedy wystarczy zapisać się jeszcze raz.' +
    phoneLine(phone);

  await sendMessage(accessToken, psid, {
    text,
    quick_replies: [{ content_type: 'text', title: '◀️ Menu', payload: 'BACK_TO_MENU' }],
  });
}

/**
 * ~23h after the customer's last message and still no slots: the window is closing
 */
export async function sendWaitlistWindowClosing(
  accessToken: string,
  psid: string,
  serviceName: string | null,
  serviceId: string | null,
  phone: string | null
): Promise<void> {
  const subject = serviceName ? `dla zabiegu „${serviceName}”` : 'do rezerwacji';
  const text =
    `⏰ Okienko się kończy. Nadal nie mamy wolnych terminów ${subject}.\n\n` +
    'Messenger pozwala nam pisać do Ciebie pierwszym tylko do 24 godzin od Twojej ostatniej wiadomości, więc wkrótce nie będziemy mogli dać Ci znać. ' +
    'Jeśli nadal chcesz dostać powiadomienie, zapisz się jeszcze raz (przycisk poniżej).' +
    phoneLine(phone);

  await sendMessage(
    accessToken,
    psid,
    {
      text,
      quick_replies: [
        {
          content_type: 'text',
          title: '🔔 Zapisz ponownie',
          payload: `WAITLIST_JOIN_${serviceId ?? 'ANY'}`,
        },
      ],
    },
    'UPDATE'
  );
}

/**
 * A slot appeared while the customer is still inside the 24h window.
 * Same flow as a normal booking: day picker first (skipped when only one day is
 * free), then hours. The conversation state must already hold service + staff.
 */
export async function sendWaitlistSlotsAvailable(
  accessToken: string,
  psid: string,
  serviceName: string,
  days: Array<{ date: string; count: number }>,
  // Hours of the only free day (used when days.length === 1)
  singleDaySlots: Slot[]
): Promise<void> {
  const opts: PickerOptions = {
    headline: `🔔 Mamy wolne terminy na „${serviceName}”!`,
    messagingType: 'UPDATE',
  };
  if (days.length === 1) {
    await sendHourSelection(accessToken, psid, days[0].date, singleDaySlots, 0, opts);
    return;
  }
  await sendDaySelection(accessToken, psid, days, 0, undefined, opts);
}

// -----------------------------------------------------------------------------
// Optional online payment (Paymove)
// -----------------------------------------------------------------------------

function formatPricePln(amountGrosze: number): string {
  return `${(amountGrosze / 100).toFixed(2).replace('.', ',')} zł`;
}

/**
 * Asks whether to pay online now or at the salon (salon has online payments enabled).
 * The slot is already locked for this customer.
 */
export async function sendPaymentChoice(
  accessToken: string,
  psid: string,
  slotId: string,
  serviceName: string,
  amountGrosze: number
): Promise<void> {
  await sendMessage(accessToken, psid, {
    text:
      `Jak chcesz zapłacić za zabieg „${serviceName}" (${formatPricePln(amountGrosze)})?\n\n` +
      `Płatność online jest opcjonalna. Wizytę zarezerwujemy w obu przypadkach.`,
    quick_replies: [
      { content_type: 'text', title: '💳 Zapłać teraz', payload: `PAY_NOW_${slotId}` },
      { content_type: 'text', title: '🏠 Na miejscu', payload: `PAY_ONSITE_${slotId}` },
    ],
  });
}

/**
 * Sends the Paymove checkout link for an already confirmed booking
 */
export async function sendPaymentLink(
  accessToken: string,
  psid: string,
  redirectUrl: string,
  serviceName: string,
  amountGrosze: number
): Promise<void> {
  await sendMessage(accessToken, psid, {
    attachment: {
      type: 'template',
      payload: {
        template_type: 'generic',
        elements: [
          {
            title: `Płatność: ${formatPricePln(amountGrosze)}`,
            subtitle: `${serviceName}. Powiadomimy Cię, gdy płatność zostanie przyjęta.`,
            buttons: [{ type: 'web_url', url: redirectUrl, title: '💳 Zapłać online' }],
          },
        ],
      },
    },
  });
}

/**
 * The online payment link could not be created: the booking stands, pay at the salon
 */
export async function sendPaymentUnavailable(
  accessToken: string,
  psid: string
): Promise<void> {
  await sendMessage(accessToken, psid, {
    text:
      'Nie udało się uruchomić płatności online 😔\n' +
      'Twoja wizyta jest zarezerwowana, a za zabieg zapłacisz na miejscu.',
  });
}

export async function sendPaymentSuccess(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails
): Promise<void> {
  const amount = booking.payment_amount_grosze
    ? ` (${formatPricePln(booking.payment_amount_grosze)})`
    : '';
  await sendMessage(accessToken, psid, {
    text:
      `Płatność${amount} została przyjęta ✅\n\n` +
      `💅 ${booking.slot.service.name}\n` +
      `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n\n` +
      `Do zobaczenia!`,
  });
}

/**
 * Online payment was rejected, cancelled or abandoned: the booking stands, pay at the salon
 */
export async function sendPaymentFailed(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails
): Promise<void> {
  await sendMessage(accessToken, psid, {
    text:
      `Płatność online nie została zrealizowana ❌\n\n` +
      `Twoja wizyta (${booking.slot.service.name}, ${formatSlotForMessenger(booking.slot.start_time)}) ` +
      `nadal jest zarezerwowana, a za zabieg zapłacisz na miejscu.`,
  });
}
