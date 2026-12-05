// =============================================================================
// Staff (Pracownik) Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type { Staff, CreateStaffInput, UpdateStaffInput } from '@slotbot/shared';

/**
 * Gets all staff for a tenant, optionally restricted to those qualified for a service
 * @param filter - 'active' | 'deleted' | 'all' (default: 'all', excludes permanently deleted)
 * @param serviceId - if provided, only returns staff assigned to this service via staff_services
 */
export async function getStaff(
  tenantId: string,
  filter: 'active' | 'deleted' | 'all' = 'all',
  serviceId?: string
): Promise<Staff[]> {
  let query = supabaseAdmin
    .from('staff')
    .select('*')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null) // Always exclude permanently deleted
    .order('name');

  if (filter === 'active') {
    query = query.eq('active', true);
  } else if (filter === 'deleted') {
    query = query.eq('active', false);
  }

  if (serviceId) {
    const { data: assignments, error: assignmentsError } = await supabaseAdmin
      .from('staff_services')
      .select('staff_id')
      .eq('service_id', serviceId);

    if (assignmentsError) {
      throw new Error(`Failed to get staff assignments: ${assignmentsError.message}`);
    }

    const staffIds = (assignments ?? []).map((a) => a.staff_id);
    if (staffIds.length === 0) {
      return [];
    }
    query = query.in('id', staffIds);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get staff: ${error.message}`);
  }

  return data as Staff[];
}

/**
 * Gets staff members qualified to perform a given service (active only)
 * Single source of truth used both by the bot flow and the frontend.
 */
export async function getQualifiedStaffForService(
  tenantId: string,
  serviceId: string
): Promise<Staff[]> {
  return getStaff(tenantId, 'active', serviceId);
}

/**
 * Gets a single staff member by ID (excludes permanently deleted)
 */
export async function getStaffMember(
  tenantId: string,
  staffId: string
): Promise<Staff | null> {
  const { data, error } = await supabaseAdmin
    .from('staff')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', staffId)
    .is('deleted_at', null)
    .single();

  if (error) return null;

  return data as Staff;
}

/**
 * Creates a new staff member
 */
export async function createStaff(
  tenantId: string,
  input: CreateStaffInput
): Promise<Staff> {
  const serviceIds = [...new Set(input.service_ids ?? [])];

  // Validate services BEFORE creating the staff member so a bad id leaves no orphan
  if (serviceIds.length > 0) {
    const { data: services, error: servicesError } = await supabaseAdmin
      .from('services')
      .select('id')
      .eq('tenant_id', tenantId)
      .in('id', serviceIds);

    if (servicesError) {
      throw new Error(`Failed to validate services: ${servicesError.message}`);
    }
    if (!services || services.length !== serviceIds.length) {
      throw new Error('One or more services not found for this tenant');
    }
  }

  const { data, error } = await supabaseAdmin
    .from('staff')
    .insert({
      tenant_id: tenantId,
      name: input.name,
      active: true,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create staff: ${error?.message}`);
  }

  if (serviceIds.length > 0) {
    const { error: insertError } = await supabaseAdmin
      .from('staff_services')
      .insert(serviceIds.map((serviceId) => ({ staff_id: data.id, service_id: serviceId })));

    if (insertError) {
      // Roll back so the user can retry without a duplicate staff member
      await supabaseAdmin.from('staff').delete().eq('id', data.id);
      throw new Error(`Failed to assign services: ${insertError.message}`);
    }
  }

  return data as Staff;
}

/**
 * Adds a `services` list ({id, name}) to each staff member for display
 */
export async function attachServices<T extends { id: string }>(
  staff: T[]
): Promise<Array<T & { services: Array<{ id: string; name: string }> }>> {
  if (staff.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from('staff_services')
    .select('staff_id, service:services(id, name, deleted_at, active)')
    .in('staff_id', staff.map((s) => s.id));

  if (error) {
    throw new Error(`Failed to get staff services: ${error.message}`);
  }

  const byStaff = new Map<string, Array<{ id: string; name: string }>>();
  for (const row of (data ?? []) as unknown as Array<{
    staff_id: string;
    service: { id: string; name: string; deleted_at: string | null; active: boolean } | null;
  }>) {
    if (!row.service || row.service.deleted_at || row.service.active === false) continue;
    const list = byStaff.get(row.staff_id) ?? [];
    list.push({ id: row.service.id, name: row.service.name });
    byStaff.set(row.staff_id, list);
  }

  return staff.map((s) => ({
    ...s,
    services: (byStaff.get(s.id) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'pl')),
  }));
}

/**
 * Updates a staff member
 */
export async function updateStaff(
  tenantId: string,
  staffId: string,
  input: UpdateStaffInput
): Promise<Staff> {
  const { data, error } = await supabaseAdmin
    .from('staff')
    .update(input)
    .eq('tenant_id', tenantId)
    .eq('id', staffId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to update staff: ${error?.message}`);
  }

  return data as Staff;
}

/**
 * Deletes a staff member (soft delete by setting active = false)
 */
export async function deleteStaff(tenantId: string, staffId: string): Promise<void> {
  // Check if staff member has any future confirmed slots
  const { data: slots } = await supabaseAdmin
    .from('slots')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('staff_id', staffId)
    .eq('status', 'CONFIRMED')
    .gte('start_time', new Date().toISOString())
    .limit(1);

  if (slots && slots.length > 0) {
    throw new Error('Cannot delete staff member with future confirmed bookings');
  }

  // Soft delete by deactivating
  const { error } = await supabaseAdmin
    .from('staff')
    .update({ active: false })
    .eq('tenant_id', tenantId)
    .eq('id', staffId);

  if (error) {
    throw new Error(`Failed to delete staff: ${error.message}`);
  }
}

/**
 * Restores a soft-deleted staff member (sets active = true)
 */
export async function restoreStaff(tenantId: string, staffId: string): Promise<Staff> {
  const { data, error } = await supabaseAdmin
    .from('staff')
    .update({ active: true })
    .eq('tenant_id', tenantId)
    .eq('id', staffId)
    .is('deleted_at', null) // Can only restore if not permanently deleted
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to restore staff: ${error?.message}`);
  }

  return data as Staff;
}

/**
 * Permanently deletes a staff member (sets deleted_at timestamp)
 * Only works on already soft-deleted staff (active = false)
 */
export async function permanentDeleteStaff(tenantId: string, staffId: string): Promise<void> {
  // Verify staff is already soft-deleted
  const { data: staff } = await supabaseAdmin
    .from('staff')
    .select('active')
    .eq('tenant_id', tenantId)
    .eq('id', staffId)
    .is('deleted_at', null)
    .single();

  if (!staff) {
    throw new Error('Staff member not found');
  }

  if (staff.active) {
    throw new Error('Cannot permanently delete an active staff member. Soft-delete it first.');
  }

  // Mark as permanently deleted
  const { error } = await supabaseAdmin
    .from('staff')
    .update({ deleted_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('id', staffId);

  if (error) {
    throw new Error(`Failed to permanently delete staff: ${error.message}`);
  }
}

/**
 * Gets the list of service IDs a staff member is assigned to
 */
export async function getStaffServiceIds(tenantId: string, staffId: string): Promise<string[]> {
  const staff = await getStaffMember(tenantId, staffId);
  if (!staff) {
    throw new Error('Staff member not found');
  }

  const { data, error } = await supabaseAdmin
    .from('staff_services')
    .select('service_id')
    .eq('staff_id', staffId);

  if (error) {
    throw new Error(`Failed to get staff services: ${error.message}`);
  }

  return (data ?? []).map((row) => row.service_id);
}

/**
 * Replaces the set of services a staff member is assigned to
 */
export async function setStaffServices(
  tenantId: string,
  staffId: string,
  serviceIds: string[]
): Promise<void> {
  const staff = await getStaffMember(tenantId, staffId);
  if (!staff) {
    throw new Error('Staff member not found');
  }

  if (serviceIds.length > 0) {
    const { data: services, error: servicesError } = await supabaseAdmin
      .from('services')
      .select('id')
      .eq('tenant_id', tenantId)
      .in('id', serviceIds);

    if (servicesError) {
      throw new Error(`Failed to validate services: ${servicesError.message}`);
    }

    if (!services || services.length !== serviceIds.length) {
      throw new Error('One or more services not found for this tenant');
    }
  }

  const { error: deleteError } = await supabaseAdmin
    .from('staff_services')
    .delete()
    .eq('staff_id', staffId);

  if (deleteError) {
    throw new Error(`Failed to update staff services: ${deleteError.message}`);
  }

  if (serviceIds.length > 0) {
    const { error: insertError } = await supabaseAdmin
      .from('staff_services')
      .insert(serviceIds.map((serviceId) => ({ staff_id: staffId, service_id: serviceId })));

    if (insertError) {
      throw new Error(`Failed to update staff services: ${insertError.message}`);
    }
  }
}
