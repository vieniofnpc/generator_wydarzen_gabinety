// =============================================================================
// Booking Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import { getWarsawDayStart, getWarsawNextDayStart } from '@slotbot/shared';
import { isValidBookingStatusTransition } from '@slotbot/shared';
import type { Booking, BookingStatus, BookingWithDetails } from '@slotbot/shared';
import { confirmSlot, releaseSlot } from './slot.service.js';
import { logActivity } from './activity.service.js';

/** Bookings that were (or will be) actually held: everything except cancelled ones */
export const HELD_BOOKING_STATUSES: BookingStatus[] = ['CONFIRMED', 'COMPLETED', 'NO_SHOW'];

/**
 * Gets all bookings for a tenant with optional filters.
 * Each booking carries `customer_no_shows`: how many times that customer did not show up.
 */
export async function getBookings(
  tenantId: string,
  options: {
    status?: BookingStatus | BookingStatus[];
    dateFrom?: string;
    dateTo?: string;
    customerId?: string;
  } = {}
): Promise<BookingWithDetails[]> {
  let query = supabaseAdmin
    .from('bookings')
    .select(`
      *,
      customer:customers(*),
      slot:slots(*, service:services(*), staff:staff(*))
    `)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (Array.isArray(options.status)) {
    query = query.in('status', options.status);
  } else if (options.status) {
    query = query.eq('status', options.status);
  }

  if (options.customerId) {
    query = query.eq('customer_id', options.customerId);
  }

  // Filter by slot date if provided
  if (options.dateFrom || options.dateTo) {
    // We need to join with slots and filter by start_time
    // For now, we'll do post-filtering
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get bookings: ${error.message}`);
  }

  let bookings = data as BookingWithDetails[];

  // Post-filter by date if needed
  if (options.dateFrom) {
    bookings = bookings.filter((b) => b.slot.start_time >= options.dateFrom!);
  }
  if (options.dateTo) {
    bookings = bookings.filter((b) => b.slot.start_time <= options.dateTo!);
  }

  return attachNoShowCounts(tenantId, bookings);
}

/**
 * Adds `customer_no_shows` (number of NO_SHOW bookings of the customer) to each booking
 */
async function attachNoShowCounts(
  tenantId: string,
  bookings: BookingWithDetails[]
): Promise<BookingWithDetails[]> {
  const customerIds = [...new Set(bookings.map((b) => b.customer_id))];
  if (customerIds.length === 0) return bookings;

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('customer_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'NO_SHOW')
    .in('customer_id', customerIds);

  if (error) {
    // The counter is informational: do not fail the whole list because of it
    console.error('Failed to count no-shows:', error);
    return bookings;
  }

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    counts.set(row.customer_id, (counts.get(row.customer_id) ?? 0) + 1);
  }

  return bookings.map((b) => ({ ...b, customer_no_shows: counts.get(b.customer_id) ?? 0 }));
}

/**
 * Gets today's bookings for a tenant
 */
export async function getTodayBookings(tenantId: string): Promise<BookingWithDetails[]> {
  const today = getWarsawDayStart();
  const tomorrow = getWarsawNextDayStart();

  return getBookings(tenantId, {
    status: HELD_BOOKING_STATUSES,
    dateFrom: today.toISOString(),
    dateTo: tomorrow.toISOString(),
  });
}

/**
 * Gets upcoming bookings for a customer
 */
export async function getCustomerBookings(
  tenantId: string,
  customerId: string
): Promise<BookingWithDetails[]> {
  const now = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      *,
      customer:customers(*),
      slot:slots(*, service:services(*), staff:staff(*))
    `)
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('status', 'CONFIRMED')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to get customer bookings: ${error.message}`);
  }

  // Filter to only future bookings
  const bookings = (data as BookingWithDetails[]).filter(
    (b) => b.slot.start_time >= now
  );

  return bookings;
}

/**
 * Gets a single booking by ID
 */
export async function getBooking(
  tenantId: string,
  bookingId: string
): Promise<BookingWithDetails | null> {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      *,
      customer:customers(*),
      slot:slots(*, service:services(*), staff:staff(*))
    `)
    .eq('tenant_id', tenantId)
    .eq('id', bookingId)
    .single();

  if (error) return null;

  return data as BookingWithDetails;
}

/**
 * Creates a booking from a locked slot
 */
export async function createBooking(
  tenantId: string,
  customerId: string,
  slotId: string,
  psid: string
): Promise<Booking> {
  // First, confirm the slot (atomic operation)
  const confirmedSlot = await confirmSlot(tenantId, slotId, psid);
  if (!confirmedSlot) {
    throw new Error('Slot is no longer available');
  }

  // Create the booking
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .insert({
      tenant_id: tenantId,
      customer_id: customerId,
      slot_id: slotId,
      status: 'CONFIRMED',
    })
    .select()
    .single();

  if (error || !data) {
    // Rollback slot confirmation
    await releaseSlot(tenantId, slotId);
    throw new Error(`Failed to create booking: ${error?.message}`);
  }

  // Log activity
  await logActivity(tenantId, customerId, 'BOOKING_CREATED', {
    booking_id: data.id,
    slot_id: slotId,
  });

  return data as Booking;
}

/**
 * Cancels a booking (by customer)
 */
export async function cancelBooking(
  tenantId: string,
  bookingId: string
): Promise<Booking> {
  const booking = await getBooking(tenantId, bookingId);
  if (!booking) {
    throw new Error('Booking not found');
  }

  assertCancellable(booking.status);

  // Update booking status
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({
      status: 'CANCELLED',
      cancelled_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('id', bookingId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to cancel booking: ${error?.message}`);
  }

  // Release the slot back to FREE
  await releaseSlot(tenantId, booking.slot_id);

  // Log activity
  await logActivity(tenantId, booking.customer_id, 'BOOKING_CANCELLED', {
    booking_id: bookingId,
    slot_id: booking.slot_id,
  });

  return data as Booking;
}

/**
 * Moves a CONFIRMED booking to another slot (customer's "Zmień termin").
 * `newSlotId` must already be LOCKED by `psid` (same flow as a normal booking).
 * The booking keeps its id and the customer never loses the old slot unless the
 * new one was successfully taken.
 */
export async function rescheduleBooking(
  tenantId: string,
  bookingId: string,
  newSlotId: string,
  psid: string
): Promise<Booking> {
  const booking = await getBooking(tenantId, bookingId);
  if (!booking) {
    throw new Error('Booking not found');
  }
  if (booking.status !== 'CONFIRMED') {
    throw new Error('Only confirmed bookings can be rescheduled');
  }
  if (new Date(booking.slot.start_time).getTime() <= Date.now()) {
    throw new Error('Booking already started');
  }
  if (booking.slot_id === newSlotId) {
    throw new Error('New slot equals the current one');
  }

  const confirmedSlot = await confirmSlot(tenantId, newSlotId, psid);
  if (!confirmedSlot) {
    throw new Error('Slot is no longer available');
  }

  // Guarded on status so a booking cancelled in the meantime is not revived
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({ slot_id: newSlotId })
    .eq('tenant_id', tenantId)
    .eq('id', bookingId)
    .eq('status', 'CONFIRMED')
    .select()
    .single();

  if (error || !data) {
    await releaseSlot(tenantId, newSlotId);
    throw new Error(`Failed to reschedule booking: ${error?.message ?? 'booking changed'}`);
  }

  await releaseSlot(tenantId, booking.slot_id);

  // Reminders were sent for the old time; the new time needs its own
  await supabaseAdmin
    .from('activity_log')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('action', 'REMINDER_SENT')
    .eq('details->>booking_id', bookingId);

  await logActivity(tenantId, booking.customer_id, 'BOOKING_RESCHEDULED', {
    booking_id: bookingId,
    from_slot_id: booking.slot_id,
    to_slot_id: newSlotId,
  });

  return data as Booking;
}

/**
 * Cancels a booking by salon (with notification)
 */
export async function cancelBookingBySalon(
  tenantId: string,
  bookingId: string,
  reason?: string
): Promise<{ booking: Booking; customer: BookingWithDetails['customer'] }> {
  const booking = await getBooking(tenantId, bookingId);
  if (!booking) {
    throw new Error('Booking not found');
  }

  assertCancellable(booking.status);

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({
      status: 'CANCELLED',
      cancelled_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('id', bookingId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to cancel booking: ${error?.message}`);
  }

  // Release the slot
  await releaseSlot(tenantId, booking.slot_id);

  // Log activity
  await logActivity(tenantId, booking.customer_id, 'BOOKING_CANCELLED_BY_SALON', {
    booking_id: bookingId,
    slot_id: booking.slot_id,
    reason,
  });

  return {
    booking: data as Booking,
    customer: booking.customer,
  };
}

/**
 * Counts active bookings for a customer: confirmed and still in the future.
 * Finished visits become COMPLETED only on the next cron run (every 5 min), so the
 * start_time check keeps them out of the count in the meantime (same rule as
 * getCustomerBookings, i.e. the "Moje wizyty" list).
 */
export async function countActiveBookings(
  tenantId: string,
  customerId: string
): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, slot:slots(start_time)')
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('status', 'CONFIRMED');

  if (error) {
    throw new Error(`Failed to count bookings: ${error.message}`);
  }

  const now = new Date().toISOString();
  return ((data ?? []) as unknown as Array<{ slot: { start_time: string } | { start_time: string }[] | null }>)
    .filter((b) => {
      const slot = Array.isArray(b.slot) ? b.slot[0] : b.slot;
      return !!slot && slot.start_time >= now;
    }).length;
}

/**
 * Gets booking statistics for dashboard
 */
export async function getBookingStats(tenantId: string): Promise<{
  today: { bookings: number; completed: number; cancelled: number; no_show: number };
  week: { bookings: number; completed: number; cancelled: number; no_show: number };
  month: { bookings: number; completed: number; cancelled: number; no_show: number };
}> {
  const now = new Date();

  const todayStart = getWarsawDayStart(now);

  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 7);

  const monthStart = new Date(now);
  monthStart.setMonth(monthStart.getMonth() - 1);

  // Get all relevant bookings in one query
  const { data: bookings } = await supabaseAdmin
    .from('bookings')
    .select('status, created_at, slot:slots(start_time)')
    .eq('tenant_id', tenantId)
    .gte('created_at', monthStart.toISOString());

  const stats = {
    today: { bookings: 0, completed: 0, cancelled: 0, no_show: 0 },
    week: { bookings: 0, completed: 0, cancelled: 0, no_show: 0 },
    month: { bookings: 0, completed: 0, cancelled: 0, no_show: 0 },
  };

  if (!bookings) return stats;

  for (const booking of bookings) {
    const createdAt = new Date(booking.created_at);
    // Before the next cron run a just-finished visit can still be CONFIRMED
    const slotTime = booking.slot ? new Date((booking.slot as unknown as { start_time: string }).start_time) : null;
    const isCompleted =
      booking.status === 'COMPLETED' ||
      (booking.status === 'CONFIRMED' && !!slotTime && slotTime < now);
    const isCancelled = booking.status === 'CANCELLED';
    const isNoShow = booking.status === 'NO_SHOW';

    // Today
    if (createdAt >= todayStart) {
      stats.today.bookings++;
      if (isCompleted) stats.today.completed++;
      if (isCancelled) stats.today.cancelled++;
      if (isNoShow) stats.today.no_show++;
    }

    // Week
    if (createdAt >= weekStart) {
      stats.week.bookings++;
      if (isCompleted) stats.week.completed++;
      if (isCancelled) stats.week.cancelled++;
      if (isNoShow) stats.week.no_show++;
    }

    // Month
    stats.month.bookings++;
    if (isCompleted) stats.month.completed++;
    if (isCancelled) stats.month.cancelled++;
    if (isNoShow) stats.month.no_show++;
  }

  return stats;
}

/**
 * Only a CONFIRMED booking can be cancelled: a finished visit (COMPLETED / NO_SHOW)
 * is in the past and its slot must not be released back to FREE.
 */
function assertCancellable(status: BookingStatus): void {
  if (status === 'CANCELLED') {
    throw new Error('Booking is already cancelled');
  }
  if (!isValidBookingStatusTransition(status, 'CANCELLED')) {
    throw new Error('Booking cannot be cancelled');
  }
}

/**
 * Marks CONFIRMED bookings whose slot has already ended as COMPLETED (called by the cron).
 * Idempotent: a missed run is caught up by the next one. Returns the number of bookings updated.
 */
export async function markCompletedBookings(): Promise<number> {
  const { data: due, error } = await supabaseAdmin
    .from('bookings')
    .select('id, slot:slots!inner(end_time)')
    .eq('status', 'CONFIRMED')
    .lt('slot.end_time', new Date().toISOString())
    .limit(500);

  if (error) {
    throw new Error(`Failed to find finished bookings: ${error.message}`);
  }
  if (!due || due.length === 0) return 0;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'COMPLETED' })
    .in('id', due.map((b) => b.id))
    .eq('status', 'CONFIRMED') // do not overwrite a booking cancelled in the meantime
    .select('id');

  if (updateError) {
    throw new Error(`Failed to mark bookings as completed: ${updateError.message}`);
  }

  return updated?.length ?? 0;
}

/**
 * Marks a booking as NO_SHOW (customer did not come). Only possible once the visit has
 * started, from CONFIRMED (cron has not run yet) or COMPLETED.
 */
export async function markBookingNoShow(
  tenantId: string,
  bookingId: string
): Promise<BookingWithDetails> {
  const booking = await getBooking(tenantId, bookingId);
  if (!booking) {
    throw new Error('Booking not found');
  }

  if (!isValidBookingStatusTransition(booking.status, 'NO_SHOW')) {
    throw new Error(
      booking.status === 'NO_SHOW' ? 'Booking is already marked as no-show' : 'Booking cannot be marked as no-show'
    );
  }

  if (new Date(booking.slot.start_time).getTime() > Date.now()) {
    throw new Error('Visit has not started yet');
  }

  return setBookingStatus(tenantId, booking, 'NO_SHOW', 'BOOKING_NO_SHOW');
}

/**
 * Reverts NO_SHOW back to COMPLETED (the salon marked it by mistake)
 */
export async function revertBookingNoShow(
  tenantId: string,
  bookingId: string
): Promise<BookingWithDetails> {
  const booking = await getBooking(tenantId, bookingId);
  if (!booking) {
    throw new Error('Booking not found');
  }

  if (booking.status !== 'NO_SHOW') {
    throw new Error('Booking is not marked as no-show');
  }

  return setBookingStatus(tenantId, booking, 'COMPLETED', 'BOOKING_NO_SHOW_REVERTED');
}

async function setBookingStatus(
  tenantId: string,
  booking: BookingWithDetails,
  status: BookingStatus,
  action: 'BOOKING_NO_SHOW' | 'BOOKING_NO_SHOW_REVERTED'
): Promise<BookingWithDetails> {
  const { error } = await supabaseAdmin
    .from('bookings')
    .update({ status })
    .eq('tenant_id', tenantId)
    .eq('id', booking.id)
    .eq('status', booking.status); // guards against a concurrent change

  if (error) {
    throw new Error(`Failed to update booking: ${error.message}`);
  }

  await logActivity(tenantId, booking.customer_id, action, {
    booking_id: booking.id,
    slot_id: booking.slot_id,
  });

  return { ...booking, status };
}
