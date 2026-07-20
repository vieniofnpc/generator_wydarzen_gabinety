// =============================================================================
// Bot Messenger Service
// Handles sending formatted messages to Messenger
// =============================================================================

import { sendMessage } from '../lib/facebook.js';
import {
  formatSlotForMessenger,
  generateGoogleCalendarUrl,
  MAX_ACTIVE_BOOKINGS,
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
  hasMore: boolean
): Promise<void> {
  if (slots.length === 0) {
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
    `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n` +
    (tenant.address ? `📍 ${tenant.address}\n` : '') +
    (tenant.google_maps_link ? `🗺️ ${tenant.google_maps_link}\n` : '');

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
    payload: `CANCEL_BOOKING_${b.id}`,
  }));

  quickReplies.push({
    content_type: 'text',
    title: '◀️ Wróć',
    payload: 'BACK_TO_MENU',
  });

  const message: MessageContent = {
    text: `Twoje nadchodzące wizyty:\n\n${bookingsList}\n\nKtórą chcesz odwołać?`,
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
 * Sends "slot taken" message
 */
export async function sendSlotTaken(
  accessToken: string,
  psid: string
): Promise<void> {
  const message: MessageContent = {
    text: 'Ups! Ten termin został właśnie zajęty 😔\nWybierz inny termin:',
    quick_replies: [
      {
        content_type: 'text',
        title: '📅 Zobacz terminy',
        payload: 'BOOK_START',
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

/**
 * Sends reminder message (uses MESSAGE_TAG for 24h policy)
 */
export async function sendReminder(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  tenant: Tenant
): Promise<void> {
  const message: MessageContent = {
    text: `Przypominamy o wizycie jutro! 💅\n\n` +
      `📍 ${tenant.name}\n` +
      `💅 ${booking.slot.service.name}\n` +
      `📅 ${formatSlotForMessenger(booking.slot.start_time)}\n` +
      (tenant.address ? `📍 ${tenant.address}\n` : '') +
      `\nDo zobaczenia! ✨`,
  };

  // Use isReminder=true to use MESSAGE_TAG
  await sendMessage(accessToken, psid, message, true);
}

/**
 * Sends cancellation by salon notification
 */
export async function sendSalonCancellation(
  accessToken: string,
  psid: string,
  booking: BookingWithDetails,
  _tenant: Tenant,
  reason?: string
): Promise<void> {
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

  // Use MESSAGE_TAG for notifications outside 24h window
  await sendMessage(accessToken, psid, message, true);
}
