// =============================================================================
// Slot Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import {
  SLOT_LOCK_TIMEOUT_MIN,
  BOOKING_HORIZON_DAYS,
  addMinutes,
  addDays,
  createDateTime,
  parseTimeToMinutes,
  getZonedDateString,
} from '@slotbot/shared';
import type {
  Slot,
  SlotWithService,
  CreateSlotInput,
  BulkCreateSlotsInput,
} from '@slotbot/shared';
import { getService } from './service.service.js';
import { getQualifiedStaffForService } from './staff.service.js';

/**
 * Gets slots for a tenant with optional filters
 */
export async function getSlots(
  tenantId: string,
  options: {
    serviceId?: string;
    staffId?: string;
    dateFrom?: string;
    dateTo?: string;
    status?: 'FREE' | 'LOCKED' | 'CONFIRMED';
    includeService?: boolean;
  } = {}
): Promise<SlotWithService[]> {
  let query = supabaseAdmin
    .from('slots')
    .select(options.includeService ? '*, service:services(*), staff:staff(*)' : '*')
    .eq('tenant_id', tenantId)
    .order('start_time');

  if (options.serviceId) {
    query = query.eq('service_id', options.serviceId);
  }

  if (options.staffId) {
    query = query.eq('staff_id', options.staffId);
  }

  if (options.dateFrom) {
    query = query.gte('start_time', options.dateFrom);
  }

  if (options.dateTo) {
    query = query.lte('start_time', options.dateTo);
  }

  if (options.status) {
    query = query.eq('status', options.status);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get slots: ${error.message}`);
  }

  const slots = data as unknown as SlotWithService[];

  // Mark FREE slots that are covered by a booking of the same staff member
  if (options.includeService && slots.length > 0) {
    const freeSlots = slots.filter((s) => s.status === 'FREE' && s.staff_id);
    if (freeSlots.length > 0) {
      const times = freeSlots.map((s) => new Date(s.start_time).getTime());
      const staffIds = [...new Set(freeSlots.map((s) => s.staff_id as string))];
      const busy = await getBusyRanges(
        tenantId,
        staffIds,
        new Date(Math.min(...times)),
        new Date(Math.max(...times))
      );
      for (const slot of freeSlots) {
        slot.blocked = overlapsBusy(slot, slot.service?.buffer_min ?? 0, busy);
      }
    }
  }

  return slots;
}

interface BusyRange {
  staffId: string;
  /** ms since epoch */
  start: number;
  /** ms since epoch, including the break after the booked service */
  end: number;
}

/**
 * Time ranges a staff member is busy: CONFIRMED slots and LOCKED slots whose lock
 * has not expired. The end of each range includes the break (buffer_min) of its service.
 */
async function getBusyRanges(
  tenantId: string,
  staffIds: string[],
  from: Date,
  to: Date,
  excludeSlotId?: string
): Promise<BusyRange[]> {
  if (staffIds.length === 0) return [];

  // Slots last at most 8h + 4h break, so a 1-day margin catches every overlap
  const margin = 24 * 60 * 60 * 1000;
  let query = supabaseAdmin
    .from('slots')
    .select('staff_id, start_time, end_time, status, lock_expires_at, service:services(buffer_min)')
    .eq('tenant_id', tenantId)
    .in('staff_id', staffIds)
    .in('status', ['CONFIRMED', 'LOCKED'])
    .gte('start_time', new Date(from.getTime() - margin).toISOString())
    .lte('start_time', new Date(to.getTime() + margin).toISOString());

  if (excludeSlotId) {
    query = query.neq('id', excludeSlotId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to get busy slots: ${error.message}`);
  }

  const now = Date.now();
  const ranges: BusyRange[] = [];
  for (const row of (data ?? []) as unknown as Array<{
    staff_id: string;
    start_time: string;
    end_time: string;
    status: string;
    lock_expires_at: string | null;
    service: { buffer_min: number } | { buffer_min: number }[] | null;
  }>) {
    if (row.status === 'LOCKED' && row.lock_expires_at && new Date(row.lock_expires_at).getTime() < now) {
      continue; // expired lock, not yet cleaned up
    }
    const service = Array.isArray(row.service) ? row.service[0] : row.service;
    const buffer = (service?.buffer_min ?? 0) * 60_000;
    ranges.push({
      staffId: row.staff_id,
      start: new Date(row.start_time).getTime(),
      end: new Date(row.end_time).getTime() + buffer,
    });
  }
  return ranges;
}

/** True when a candidate slot (plus its own break) collides with a busy range */
function overlapsBusy(
  candidate: { staff_id: string | null; start_time: string; end_time: string },
  candidateBufferMin: number,
  busy: BusyRange[]
): boolean {
  if (!candidate.staff_id) return false;
  const start = new Date(candidate.start_time).getTime();
  const end = new Date(candidate.end_time).getTime() + candidateBufferMin * 60_000;
  return busy.some((b) => b.staffId === candidate.staff_id && start < b.end && b.start < end);
}

/**
 * Gets available (FREE) slots for booking.
 * staffId: a specific staff member's slots only, or null for "no preference"
 * (returns the earliest FREE slot across any qualified staff member, since no
 * staff filter is applied and results are already ordered by start_time).
 *
 * Slots of the same staff member that overlap an existing booking (including the
 * break after it) are hidden, even when they belong to a different service or
 * were generated with a smaller interval than the service duration.
 */
export async function getAvailableSlots(
  tenantId: string,
  serviceId: string,
  staffId: string | null,
  limit = 10,
  offset = 0
): Promise<Slot[]> {
  const now = new Date();
  const maxDate = addDays(now, BOOKING_HORIZON_DAYS);

  let query = supabaseAdmin
    .from('slots')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('service_id', serviceId)
    .eq('status', 'FREE')
    .gte('start_time', now.toISOString())
    .lte('start_time', maxDate.toISOString())
    .order('start_time')
    .limit(1000);

  if (staffId) {
    query = query.eq('staff_id', staffId);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get available slots: ${error.message}`);
  }

  const candidates = data as Slot[];
  const staffIds = [...new Set(candidates.map((s) => s.staff_id).filter((id): id is string => !!id))];
  const [busy, service] = await Promise.all([
    getBusyRanges(tenantId, staffIds, now, maxDate),
    getService(tenantId, serviceId),
  ]);
  const bufferMin = service?.buffer_min ?? 0;

  return candidates
    .filter((slot) => !overlapsBusy(slot, bufferMin, busy))
    .slice(offset, offset + limit);
}

/**
 * Gets a single slot by ID
 */
export async function getSlot(
  tenantId: string,
  slotId: string
): Promise<SlotWithService | null> {
  const { data, error } = await supabaseAdmin
    .from('slots')
    .select('*, service:services(*), staff:staff(*)')
    .eq('tenant_id', tenantId)
    .eq('id', slotId)
    .single();

  if (error) return null;

  return data as SlotWithService;
}

/**
 * Validates that a staff member is assigned to a given service; throws if not.
 * Exported for reuse by schedule-template.service.ts.
 */
export async function assertStaffQualified(tenantId: string, serviceId: string, staffId: string): Promise<void> {
  const qualified = await getQualifiedStaffForService(tenantId, serviceId);
  if (!qualified.some((s) => s.id === staffId)) {
    throw new Error('Staff member is not assigned to this service');
  }
}

/**
 * Creates a single slot
 */
export async function createSlot(
  tenantId: string,
  input: CreateSlotInput
): Promise<Slot> {
  await assertStaffQualified(tenantId, input.service_id, input.staff_id);

  const { data, error } = await supabaseAdmin
    .from('slots')
    .insert({
      tenant_id: tenantId,
      service_id: input.service_id,
      staff_id: input.staff_id,
      start_time: input.start_time,
      end_time: input.end_time,
      status: 'FREE',
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create slot: ${error?.message}`);
  }

  return data as Slot;
}

/**
 * Creates multiple slots (bulk creation)
 * Example: "Create slots every 30 minutes from 10:00 to 16:00 for Manicure on 2024-01-20"
 */
export async function createSlotsBulk(
  tenantId: string,
  input: BulkCreateSlotsInput
): Promise<Slot[]> {
  // Get service to know the duration
  const service = await getService(tenantId, input.service_id);
  if (!service) {
    throw new Error('Service not found');
  }

  await assertStaffQualified(tenantId, input.service_id, input.staff_id);

  const slots: Array<{
    tenant_id: string;
    service_id: string;
    staff_id: string;
    start_time: string;
    end_time: string;
    status: 'FREE';
  }> = [];

  const startMinutes = parseTimeToMinutes(input.start_time);
  const endMinutes = parseTimeToMinutes(input.end_time);
  const intervalMinutes = input.interval_min || service.duration_min;

  for (let minutes = startMinutes; minutes + service.duration_min <= endMinutes; minutes += intervalMinutes) {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    const timeStr = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;

    const startTime = createDateTime(input.date, timeStr);
    const endTime = addMinutes(startTime, service.duration_min);

    slots.push({
      tenant_id: tenantId,
      service_id: input.service_id,
      staff_id: input.staff_id,
      start_time: startTime.toISOString(),
      end_time: endTime.toISOString(),
      status: 'FREE',
    });
  }

  if (slots.length === 0) {
    return [];
  }

  const { data, error } = await supabaseAdmin.from('slots').insert(slots).select();

  if (error) {
    throw new Error(`Failed to create slots: ${error.message}`);
  }

  return data as Slot[];
}

/**
 * Locks a slot for a customer (atomic operation)
 * Returns the locked slot or null if already taken
 */
export async function lockSlot(
  tenantId: string,
  slotId: string,
  psid: string
): Promise<Slot | null> {
  const lockExpiry = addMinutes(new Date(), SLOT_LOCK_TIMEOUT_MIN);

  // Atomic update - only succeeds if slot is FREE
  const { data, error } = await supabaseAdmin
    .from('slots')
    .update({
      status: 'LOCKED',
      locked_by_psid: psid,
      lock_expires_at: lockExpiry.toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('id', slotId)
    .eq('status', 'FREE')
    .select()
    .single();

  if (error || !data) {
    // Slot was not FREE (either already locked or confirmed)
    return null;
  }

  // Reject (and release) the slot if it overlaps another booking of the same staff
  // member - protects against stale buttons and concurrent bookings.
  const locked = data as Slot;
  if (locked.staff_id) {
    const start = new Date(locked.start_time);
    const [busy, service] = await Promise.all([
      getBusyRanges(tenantId, [locked.staff_id], start, new Date(locked.end_time), locked.id),
      getService(tenantId, locked.service_id),
    ]);
    if (overlapsBusy(locked, service?.buffer_min ?? 0, busy)) {
      await unlockSlot(tenantId, locked.id, psid);
      return null;
    }
  }

  return locked;
}

/**
 * Unlocks a slot (releases the lock)
 */
export async function unlockSlot(
  tenantId: string,
  slotId: string,
  psid?: string
): Promise<void> {
  let query = supabaseAdmin
    .from('slots')
    .update({
      status: 'FREE',
      locked_by_psid: null,
      lock_expires_at: null,
    })
    .eq('tenant_id', tenantId)
    .eq('id', slotId)
    .eq('status', 'LOCKED');

  // If psid provided, only unlock if locked by this user
  if (psid) {
    query = query.eq('locked_by_psid', psid);
  }

  await query;
}

/**
 * Confirms a locked slot (changes status to CONFIRMED)
 */
export async function confirmSlot(
  tenantId: string,
  slotId: string,
  psid: string
): Promise<Slot | null> {
  const { data, error } = await supabaseAdmin
    .from('slots')
    .update({
      status: 'CONFIRMED',
      locked_by_psid: null,
      lock_expires_at: null,
    })
    .eq('tenant_id', tenantId)
    .eq('id', slotId)
    .eq('status', 'LOCKED')
    .eq('locked_by_psid', psid)
    .select()
    .single();

  if (error || !data) {
    return null;
  }

  return data as Slot;
}

/**
 * Releases a confirmed slot back to FREE (when booking is cancelled)
 */
export async function releaseSlot(tenantId: string, slotId: string): Promise<void> {
  await supabaseAdmin
    .from('slots')
    .update({
      status: 'FREE',
      locked_by_psid: null,
      lock_expires_at: null,
    })
    .eq('tenant_id', tenantId)
    .eq('id', slotId);
}

/**
 * Deletes a slot
 */
export async function deleteSlot(tenantId: string, slotId: string): Promise<void> {
  // Only delete if not CONFIRMED
  const { error } = await supabaseAdmin
    .from('slots')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('id', slotId)
    .neq('status', 'CONFIRMED');

  if (error) {
    throw new Error(`Failed to delete slot: ${error.message}`);
  }
}

/**
 * Cleans up expired locks (called by CRON)
 */
export async function cleanupExpiredLocks(): Promise<number> {
  const now = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from('slots')
    .update({
      status: 'FREE',
      locked_by_psid: null,
      lock_expires_at: null,
    })
    .eq('status', 'LOCKED')
    .lt('lock_expires_at', now)
    .select();

  if (error) {
    console.error('Failed to cleanup expired locks:', error);
    return 0;
  }

  return data?.length ?? 0;
}

/**
 * "No preference" returns the same hour for every qualified staff member; show each
 * hour once (the first slot wins - results are ordered by start time).
 */
export function uniqueByStart<T extends { start_time: string }>(slots: T[]): T[] {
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
export async function getAvailableDays(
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
