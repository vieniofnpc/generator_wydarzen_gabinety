// =============================================================================
// Bot Handler Service
// Main orchestrator for Messenger bot conversation flow
// =============================================================================

import { getUserProfile } from '../lib/facebook.js';
import { parsePayload, MAX_ACTIVE_BOOKINGS, getZonedDateString } from '@slotbot/shared';
import type { Tenant } from '@slotbot/shared';
import { getTenantByPageId } from './tenant.service.js';
import { getServices } from './service.service.js';
import { getQualifiedStaffForService } from './staff.service.js';
import { getAvailableSlots, lockSlot, unlockSlot, getSlot } from './slot.service.js';
import { getCustomerByPsid, upsertCustomer } from './customer.service.js';
import {
  createBooking,
  cancelBooking,
  getCustomerBookings,
  countActiveBookings,
  getBooking,
} from './booking.service.js';
import {
  getOrCreateState,
  transitionState,
  resetState,
  clearState,
  setSlotOffset,
} from './bot-state.service.js';
import { joinWaitlist, touchCustomerWindow } from './waitlist.service.js';
import * as messenger from './bot-messenger.service.js';

/**
 * Main handler for incoming Messenger events
 */
export async function handleMessengerEvent(
  pageId: string,
  senderPsid: string,
  event: {
    type: 'message' | 'postback' | 'optin';
    text?: string;
    payload?: string;
    quickReplyPayload?: string;
    ref?: string;
  }
): Promise<void> {
  // Get tenant by Facebook Page ID
  const tenant = await getTenantByPageId(pageId);
  if (!tenant || !tenant.fb_access_token) {
    console.error(`No tenant found for page ${pageId}`);
    return;
  }

  const accessToken = tenant.fb_access_token;

  // Any message from the customer restarts Messenger's 24h messaging window
  await touchCustomerWindow(tenant.id, senderPsid);

  try {
    // Handle postback or quick reply payload
    const payload = event.payload || event.quickReplyPayload;
    if (payload) {
      await handlePayload(tenant, accessToken, senderPsid, payload);
      return;
    }

    // Handle optin (from m.me link with ref)
    if (event.type === 'optin' && event.ref) {
      await handleOptin(tenant, accessToken, senderPsid, event.ref);
      return;
    }

    // Handle text message (fallback)
    if (event.type === 'message' && event.text) {
      await handleTextMessage(tenant, accessToken, senderPsid, event.text);
      return;
    }
  } catch (error) {
    console.error('Error handling messenger event:', error);
    // Send generic error message
    try {
      await messenger.sendFallback(accessToken, senderPsid);
    } catch {
      // Ignore send errors
    }
  }
}

/**
 * Handles postback and quick reply payloads
 */
async function handlePayload(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  payload: string
): Promise<void> {
  const parsed = parsePayload(payload);

  switch (parsed.type) {
    case 'GET_STARTED':
    case 'BACK_TO_MENU':
      await handleGetStarted(tenant, accessToken, psid);
      break;

    case 'BOOK_START':
      await handleBookStart(tenant, accessToken, psid);
      break;

    case 'BOOK_DONE':
      await messenger.sendBookingDone(accessToken, psid);
      break;

    case 'SERVICE':
      await handleServiceSelection(tenant, accessToken, psid, parsed.id!);
      break;

    case 'STAFF':
      await handleStaffSelection(tenant, accessToken, psid, parsed.id!);
      break;

    case 'SLOT':
      await handleSlotSelection(tenant, accessToken, psid, parsed.id!);
      break;

    case 'CONFIRM_BOOKING':
      await handleConfirmBooking(tenant, accessToken, psid);
      break;

    case 'BOOK_MANAGE':
      await handleManageBookings(tenant, accessToken, psid);
      break;

    case 'CANCEL_BOOKING':
      await handleCancelBooking(tenant, accessToken, psid, parsed.id!);
      break;

    case 'MORE_SLOTS': // legacy button from the old list flow
      await handleDays(tenant, accessToken, psid, 0);
      break;

    case 'DAYS':
      await handleDays(tenant, accessToken, psid, parseInt(parsed.id ?? '0', 10) || 0);
      break;

    case 'DATE':
      await handleDate(tenant, accessToken, psid, parsed.id ?? '');
      break;

    case 'WAITLIST_JOIN':
      await handleWaitlistJoin(tenant, accessToken, psid, parsed.id!);
      break;

    default:
      await messenger.sendFallback(accessToken, psid);
  }
}

/**
 * Handles GET_STARTED payload (first interaction)
 */
async function handleGetStarted(
  tenant: Tenant,
  accessToken: string,
  psid: string
): Promise<void> {
  // Get or create customer
  const profile = await getUserProfile(accessToken, psid);
  await upsertCustomer(tenant.id, {
    psid,
    first_name: profile.first_name,
  });

  // Reset state
  await resetState(tenant.id, psid);
  await setSlotOffset(tenant.id, psid, 0);

  // Send welcome message
  await messenger.sendWelcome(accessToken, psid, profile.first_name);

  // Transition to WELCOME state
  await transitionState(tenant.id, psid, 'WELCOME');
}

/**
 * Handles BOOK_START payload
 */
async function handleBookStart(
  tenant: Tenant,
  accessToken: string,
  psid: string
): Promise<void> {
  // Check active bookings limit
  const customer = await getCustomerByPsid(tenant.id, psid);
  if (customer) {
    const activeCount = await countActiveBookings(tenant.id, customer.id);
    if (activeCount >= MAX_ACTIVE_BOOKINGS) {
      await messenger.sendMaxBookingsReached(accessToken, psid);
      return;
    }
  }

  // Get active services
  const services = await getServices(tenant.id, 'active');

  if (services.length === 0) {
    // Nothing to book: offer the waitlist (and the salon's phone, if set)
    await messenger.sendNoServices(accessToken, psid, tenant.phone);
    return;
  }

  // Send service selection
  await messenger.sendServiceSelection(
    accessToken,
    psid,
    services,
    tenant.settings.display.showPrices
  );

  // Transition to SELECT_SERVICE state
  await transitionState(tenant.id, psid, 'SELECT_SERVICE');
  await setSlotOffset(tenant.id, psid, 0);
}

/**
 * Handles service selection
 * If the service has more than one qualified staff member, asks the customer
 * to pick one. If it has 0 or 1, silently skips straight to slot selection
 * (0 = no staff configured for this tenant, backward-compatible with the
 * pre-staff flow; 1 = unambiguous, no point asking).
 */
async function handleServiceSelection(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  serviceId: string
): Promise<void> {
  const qualifiedStaff = await getQualifiedStaffForService(tenant.id, serviceId);

  if (qualifiedStaff.length <= 1) {
    const staffId = qualifiedStaff[0]?.id ?? null;
    await proceedToSlotSelection(tenant, accessToken, psid, serviceId, staffId);
    return;
  }

  await messenger.sendStaffSelection(accessToken, psid, qualifiedStaff);

  await transitionState(tenant.id, psid, 'SELECT_STAFF', {
    selectedServiceId: serviceId,
    selectedSlotId: null,
  });
}

/**
 * Handles staff selection (only reached when a service had >1 qualified staff)
 */
async function handleStaffSelection(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  rawId: string
): Promise<void> {
  const state = await getOrCreateState(tenant.id, psid);
  if (!state.selected_service_id) {
    await messenger.sendFallback(accessToken, psid);
    return;
  }

  const staffId = rawId === 'ANY' ? null : rawId;
  await proceedToSlotSelection(tenant, accessToken, psid, state.selected_service_id, staffId);
}

/**
 * Shared tail of the service/staff selection flow: fetches available slots
 * (for a specific staff member, or across all qualified staff if staffId is
 * null) and transitions to SELECT_SLOT.
 */
async function proceedToSlotSelection(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  serviceId: string,
  staffId: string | null
): Promise<void> {
  // Reset pagination
  await setSlotOffset(tenant.id, psid, 0);

  // Step 1: day picker
  const days = await getAvailableDays(tenant.id, serviceId, staffId);
  await messenger.sendDaySelection(accessToken, psid, days, 0, {
    serviceId,
    phone: tenant.phone,
  });

  // Transition to SELECT_SLOT state with selected service/staff
  await transitionState(tenant.id, psid, 'SELECT_SLOT', {
    selectedServiceId: serviceId,
    selectedStaffId: staffId,
    selectedSlotId: null,
  });
}

/**
 * Handles "Powiadom mnie" - signs the customer up for a free-slot notification
 */
async function handleWaitlistJoin(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  rawId: string
): Promise<void> {
  let customer = await getCustomerByPsid(tenant.id, psid);
  if (!customer) {
    const profile = await getUserProfile(accessToken, psid);
    customer = await upsertCustomer(tenant.id, { psid, first_name: profile.first_name });
  }

  const serviceId = rawId === 'ANY' ? null : rawId;

  // Keep the staff member she picked, if she was choosing for this service
  const state = await getOrCreateState(tenant.id, psid);
  const staffId =
    serviceId && state.selected_service_id === serviceId ? state.selected_staff_id : null;

  const { windowEnd } = await joinWaitlist(tenant.id, customer.id, psid, serviceId, staffId);

  await messenger.sendWaitlistJoined(accessToken, psid, windowEnd, tenant.phone);
}

/**
 * Handles slot selection
 */
async function handleSlotSelection(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  slotId: string
): Promise<void> {
  // Try to lock the slot
  const lockedSlot = await lockSlot(tenant.id, slotId, psid);

  if (!lockedSlot) {
    // Slot was taken
    await messenger.sendSlotTaken(accessToken, psid);
    return;
  }

  // Get slot details for confirmation
  const slot = await getSlot(tenant.id, slotId);
  if (!slot) {
    await unlockSlot(tenant.id, slotId, psid);
    await messenger.sendSlotTaken(accessToken, psid);
    return;
  }

  // Auto-confirm immediately (simplified flow)
  await handleConfirmBookingInternal(tenant, accessToken, psid, slotId);
}

/**
 * Handles booking confirmation
 */
async function handleConfirmBooking(
  tenant: Tenant,
  accessToken: string,
  psid: string
): Promise<void> {
  const state = await getOrCreateState(tenant.id, psid);
  if (!state.selected_slot_id) {
    await messenger.sendFallback(accessToken, psid);
    return;
  }

  await handleConfirmBookingInternal(tenant, accessToken, psid, state.selected_slot_id);
}

/**
 * Internal booking confirmation logic
 */
async function handleConfirmBookingInternal(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  slotId: string
): Promise<void> {
  // Get or create customer
  const customer = await getCustomerByPsid(tenant.id, psid);
  if (!customer) {
    await messenger.sendFallback(accessToken, psid);
    return;
  }

  try {
    // Create booking (this confirms the slot)
    const booking = await createBooking(tenant.id, customer.id, slotId, psid);

    // Get full booking details
    const fullBooking = await getBooking(tenant.id, booking.id);
    if (!fullBooking) {
      throw new Error('Booking created but not found');
    }

    // Send confirmation
    await messenger.sendBookingConfirmation(accessToken, psid, fullBooking, tenant);

    // Clear state
    await clearState(tenant.id, psid);
    await setSlotOffset(tenant.id, psid, 0);

    // Transition to BOOKED state
    await transitionState(tenant.id, psid, 'BOOKED');
  } catch (error) {
    console.error('Booking creation failed:', error);
    await messenger.sendSlotTaken(accessToken, psid);
  }
}

/**
 * Handles "My bookings" (BOOK_MANAGE payload)
 */
async function handleManageBookings(
  tenant: Tenant,
  accessToken: string,
  psid: string
): Promise<void> {
  const customer = await getCustomerByPsid(tenant.id, psid);

  if (!customer) {
    // New user with no bookings
    await messenger.sendMyBookings(accessToken, psid, []);
    return;
  }

  const bookings = await getCustomerBookings(tenant.id, customer.id);
  await messenger.sendMyBookings(accessToken, psid, bookings);

  // Transition to MANAGE_MENU state
  await transitionState(tenant.id, psid, 'MANAGE_MENU');
}

/**
 * Handles booking cancellation by customer
 */
async function handleCancelBooking(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  bookingId: string
): Promise<void> {
  try {
    const booking = await getBooking(tenant.id, bookingId);
    if (!booking) {
      await messenger.sendFallback(accessToken, psid);
      return;
    }

    // Verify the booking belongs to this customer
    const customer = await getCustomerByPsid(tenant.id, psid);
    if (!customer || booking.customer_id !== customer.id) {
      await messenger.sendFallback(accessToken, psid);
      return;
    }

    // Cancel the booking
    await cancelBooking(tenant.id, bookingId);

    // Send confirmation
    await messenger.sendCancellationConfirmation(
      accessToken,
      psid,
      booking.slot.service.name,
      booking.slot.start_time
    );

    // Transition to CANCELLED state, then back to WELCOME
    await transitionState(tenant.id, psid, 'CANCELLED');
    await clearState(tenant.id, psid);
  } catch (error) {
    console.error('Cancellation failed:', error);
    await messenger.sendFallback(accessToken, psid);
  }
}

/**
 * "No preference" returns the same hour for every qualified staff member; show each
 * hour once (the first slot wins - results are ordered by start time).
 */
function uniqueByStart<T extends { start_time: string }>(slots: T[]): T[] {
  const seen = new Set<number>();
  return slots.filter((s) => {
    const t = new Date(s.start_time).getTime();
    if (seen.has(t)) return false;
    seen.add(t);
    return true;
  });
}

/**
 * Groups free slots (Warsaw time) by calendar day
 */
async function getAvailableDays(
  tenantId: string,
  serviceId: string,
  staffId: string | null
): Promise<Array<{ date: string; count: number }>> {
  const slots = uniqueByStart(await getAvailableSlots(tenantId, serviceId, staffId, 1000));
  const counts = new Map<string, number>();
  for (const slot of slots) {
    const date = getZonedDateString(new Date(slot.start_time));
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));
}

/**
 * Day picker (also used for "other day" / paging)
 */
async function handleDays(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  offset: number
): Promise<void> {
  const state = await getOrCreateState(tenant.id, psid);
  if (!state.selected_service_id) {
    await messenger.sendFallback(accessToken, psid);
    return;
  }

  const days = await getAvailableDays(tenant.id, state.selected_service_id, state.selected_staff_id);
  await messenger.sendDaySelection(accessToken, psid, days, Math.max(0, offset), {
    serviceId: state.selected_service_id,
    phone: tenant.phone,
  });
}

/**
 * Hour picker for the chosen day. Payload id: "YYYY-MM-DD" or "YYYY-MM-DD_<offset>"
 */
async function handleDate(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  rawId: string
): Promise<void> {
  const [date, rawOffset] = rawId.split('_');
  const state = await getOrCreateState(tenant.id, psid);
  if (!state.selected_service_id || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
    await messenger.sendFallback(accessToken, psid);
    return;
  }

  const all = await getAvailableSlots(tenant.id, state.selected_service_id, state.selected_staff_id, 1000);
  const slots = uniqueByStart(all).filter((s) => getZonedDateString(new Date(s.start_time)) === date);

  if (slots.length === 0) {
    // Day filled up in the meantime: back to the day picker
    await handleDays(tenant, accessToken, psid, 0);
    return;
  }

  await messenger.sendHourSelection(accessToken, psid, date, slots, parseInt(rawOffset ?? '0', 10) || 0);
}

/**
 * Handles optin from m.me link with ref
 */
async function handleOptin(
  tenant: Tenant,
  accessToken: string,
  psid: string,
  _ref: string
): Promise<void> {
  // For now, treat same as GET_STARTED
  // In the future, could use ref for tracking or specific flows
  await handleGetStarted(tenant, accessToken, psid);
}

/**
 * Handles free text messages (fallback)
 */
async function handleTextMessage(
  _tenant: Tenant,
  accessToken: string,
  psid: string,
  _text: string
): Promise<void> {
  // Always send fallback with menu buttons
  await messenger.sendFallback(accessToken, psid);
}
