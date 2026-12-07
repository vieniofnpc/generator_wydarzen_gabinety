// =============================================================================
// Booking Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import { getWarsawDayStart, getWarsawNextDayStart } from '@slotbot/shared';
import type { Booking, BookingWithDetails } from '@slotbot/shared';
import { confirmSlot, releaseSlot } from './slot.service.js';
import { logActivity } from './activity.service.js';

/**
 * Gets all bookings for a tenant with optional filters
 */
export async function getBookings(
  tenantId: string,
  options: {
    status?: 'CONFIRMED' | 'CANCELLED';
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

  if (options.status) {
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

  return bookings;
}

/**
 * Gets today's bookings for a tenant
 */
export async function getTodayBookings(tenantId: string): Promise<BookingWithDetails[]> {
  const today = getWarsawDayStart();
  const tomorrow = getWarsawNextDayStart();

  return getBookings(tenantId, {
    status: 'CONFIRMED',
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

  if (booking.status === 'CANCELLED') {
    throw new Error('Booking is already cancelled');
  }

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
 * Visits that already took place stay CONFIRMED in the database, so they must be
 * excluded here (same rule as getCustomerBookings, i.e. the "Moje wizyty" list).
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
  today: { bookings: number; completed: number; cancelled: number };
  week: { bookings: number; completed: number; cancelled: number };
  month: { bookings: number; completed: number; cancelled: number };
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
    today: { bookings: 0, completed: 0, cancelled: 0 },
    week: { bookings: 0, completed: 0, cancelled: 0 },
    month: { bookings: 0, completed: 0, cancelled: 0 },
  };

  if (!bookings) return stats;

  for (const booking of bookings) {
    const createdAt = new Date(booking.created_at);
    const slotTime = booking.slot ? new Date((booking.slot as unknown as { start_time: string }).start_time) : null;
    const isCompleted = slotTime && slotTime < now && booking.status === 'CONFIRMED';
    const isCancelled = booking.status === 'CANCELLED';

    // Today
    if (createdAt >= todayStart) {
      stats.today.bookings++;
      if (isCompleted) stats.today.completed++;
      if (isCancelled) stats.today.cancelled++;
    }

    // Week
    if (createdAt >= weekStart) {
      stats.week.bookings++;
      if (isCompleted) stats.week.completed++;
      if (isCancelled) stats.week.cancelled++;
    }

    // Month
    stats.month.bookings++;
    if (isCompleted) stats.month.completed++;
    if (isCancelled) stats.month.cancelled++;
  }

  return stats;
}
