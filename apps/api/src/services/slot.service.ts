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

  return data as unknown as SlotWithService[];
}

/**
 * Gets available (FREE) slots for booking.
 * staffId: a specific staff member's slots only, or null for "no preference"
 * (returns the earliest FREE slot across any qualified staff member, since no
 * staff filter is applied and results are already ordered by start_time).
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
    .range(offset, offset + limit - 1);

  if (staffId) {
    query = query.eq('staff_id', staffId);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get available slots: ${error.message}`);
  }

  return data as Slot[];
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

  return data as Slot;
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
