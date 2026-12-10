// =============================================================================
// Bot State Machine Service
// Manages conversation state for Messenger bot
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import {
  isValidStateTransition,
  VALID_STATE_TRANSITIONS,
} from '@slotbot/shared';
import type { CustomerState, CustomerStateRecord } from '@slotbot/shared';

/**
 * Gets current state for a customer
 */
export async function getState(
  tenantId: string,
  psid: string
): Promise<CustomerStateRecord | null> {
  const { data, error } = await supabaseAdmin
    .from('customer_state')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('psid', psid)
    .single();

  if (error) return null;

  return data as CustomerStateRecord;
}

/**
 * Creates initial state for a new customer
 */
export async function createState(
  tenantId: string,
  psid: string
): Promise<CustomerStateRecord> {
  const { data, error } = await supabaseAdmin
    .from('customer_state')
    .insert({
      psid,
      tenant_id: tenantId,
      state: 'NEW' as CustomerState,
      selected_service_id: null,
      selected_staff_id: null,
      selected_slot_id: null,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create state: ${error?.message}`);
  }

  return data as CustomerStateRecord;
}

/**
 * Gets or creates state for a customer
 */
export async function getOrCreateState(
  tenantId: string,
  psid: string
): Promise<CustomerStateRecord> {
  const existing = await getState(tenantId, psid);
  if (existing) return existing;
  return createState(tenantId, psid);
}

/**
 * Transitions to a new state (with validation)
 */
export async function transitionState(
  tenantId: string,
  psid: string,
  newState: CustomerState,
  data?: {
    selectedServiceId?: string | null;
    selectedStaffId?: string | null;
    selectedSlotId?: string | null;
    rescheduleBookingId?: string | null;
  }
): Promise<CustomerStateRecord> {
  const current = await getOrCreateState(tenantId, psid);

  // Validate transition
  if (!isValidStateTransition(current.state, newState)) {
    console.warn(
      `Invalid state transition: ${current.state} -> ${newState} for PSID ${psid}`
    );
    // Don't throw, just return current state
    return current;
  }

  const updateData: Partial<CustomerStateRecord> = {
    state: newState,
    updated_at: new Date().toISOString(),
  };

  if (data?.selectedServiceId !== undefined) {
    updateData.selected_service_id = data.selectedServiceId;
  }

  if (data?.selectedStaffId !== undefined) {
    updateData.selected_staff_id = data.selectedStaffId;
  }

  if (data?.selectedSlotId !== undefined) {
    updateData.selected_slot_id = data.selectedSlotId;
  }

  if (data?.rescheduleBookingId !== undefined) {
    updateData.reschedule_booking_id = data.rescheduleBookingId;
  }

  const { data: updated, error } = await supabaseAdmin
    .from('customer_state')
    .update(updateData)
    .eq('tenant_id', tenantId)
    .eq('psid', psid)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to transition state: ${error?.message}`);
  }

  return updated as CustomerStateRecord;
}

/**
 * Puts the customer straight into slot selection for a service/staff, regardless of
 * the current state. Used when WE start the conversation (e.g. waitlist notification),
 * where a validated transition could be rejected and silently drop the selection.
 */
export async function setSlotSelection(
  tenantId: string,
  psid: string,
  serviceId: string,
  staffId: string | null,
  rescheduleBookingId: string | null = null
): Promise<void> {
  await getOrCreateState(tenantId, psid);
  await supabaseAdmin
    .from('customer_state')
    .update({
      state: 'SELECT_SLOT' as CustomerState,
      selected_service_id: serviceId,
      selected_staff_id: staffId,
      selected_slot_id: null,
      reschedule_booking_id: rescheduleBookingId,
      slot_offset: 0,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}

/**
 * Leaves "Zmień termin" mode (a validated state transition may be rejected and
 * would leave the reschedule marker behind)
 */
export async function clearRescheduleBooking(tenantId: string, psid: string): Promise<void> {
  await supabaseAdmin
    .from('customer_state')
    .update({ reschedule_booking_id: null })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}

/**
 * Sets selected service ID
 */
export async function setSelectedService(
  tenantId: string,
  psid: string,
  serviceId: string
): Promise<void> {
  await supabaseAdmin
    .from('customer_state')
    .update({
      selected_service_id: serviceId,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}

/**
 * Sets selected slot ID
 */
export async function setSelectedSlot(
  tenantId: string,
  psid: string,
  slotId: string
): Promise<void> {
  await supabaseAdmin
    .from('customer_state')
    .update({
      selected_slot_id: slotId,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}

/**
 * Resets state to WELCOME (clears selections)
 */
export async function resetState(
  tenantId: string,
  psid: string
): Promise<CustomerStateRecord> {
  const { data, error } = await supabaseAdmin
    .from('customer_state')
    .update({
      state: 'WELCOME' as CustomerState,
      selected_service_id: null,
      selected_staff_id: null,
      selected_slot_id: null,
      reschedule_booking_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('psid', psid)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to reset state: ${error?.message}`);
  }

  return data as CustomerStateRecord;
}

/**
 * Clears state completely (after booking or cancellation)
 */
export async function clearState(tenantId: string, psid: string): Promise<void> {
  await supabaseAdmin
    .from('customer_state')
    .update({
      state: 'WELCOME' as CustomerState,
      selected_service_id: null,
      selected_staff_id: null,
      selected_slot_id: null,
      reschedule_booking_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}

/**
 * Gets valid next states from current state
 */
export function getValidNextStates(currentState: CustomerState): CustomerState[] {
  return (VALID_STATE_TRANSITIONS[currentState] ?? []) as CustomerState[];
}

/**
 * Gets slot list pagination offset (persisted, safe for serverless)
 */
export async function getSlotOffset(tenantId: string, psid: string): Promise<number> {
  const { data } = await supabaseAdmin
    .from('customer_state')
    .select('slot_offset')
    .eq('tenant_id', tenantId)
    .eq('psid', psid)
    .single();
  return (data as { slot_offset?: number } | null)?.slot_offset ?? 0;
}

/**
 * Sets slot list pagination offset
 */
export async function setSlotOffset(
  tenantId: string,
  psid: string,
  offset: number
): Promise<void> {
  await supabaseAdmin
    .from('customer_state')
    .update({ slot_offset: offset })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);
}
