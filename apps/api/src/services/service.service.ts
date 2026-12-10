// =============================================================================
// Service (Zabieg) Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type { Service, CreateServiceInput, UpdateServiceInput } from '@slotbot/shared';

/**
 * Gets all services for a tenant
 * @param filter - 'active' | 'deleted' | 'all' (default: 'all', excludes permanently deleted)
 */
export async function getServices(
  tenantId: string,
  filter: 'active' | 'deleted' | 'all' = 'all'
): Promise<Service[]> {
  let query = supabaseAdmin
    .from('services')
    .select('*')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null) // Always exclude permanently deleted
    .order('name');

  if (filter === 'active') {
    query = query.eq('active', true);
  } else if (filter === 'deleted') {
    query = query.eq('active', false);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get services: ${error.message}`);
  }

  return data as Service[];
}

/**
 * Gets a single service by ID (excludes permanently deleted)
 */
export async function getService(
  tenantId: string,
  serviceId: string
): Promise<Service | null> {
  const { data, error } = await supabaseAdmin
    .from('services')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', serviceId)
    .is('deleted_at', null)
    .single();

  if (error) return null;

  return data as Service;
}

/**
 * Creates a new service
 */
export async function createService(
  tenantId: string,
  input: CreateServiceInput
): Promise<Service> {
  const { data, error } = await supabaseAdmin
    .from('services')
    .insert({
      tenant_id: tenantId,
      name: input.name,
      duration_min: input.duration_min,
      buffer_min: input.buffer_min ?? 0,
      prep_notes: input.prep_notes ?? null,
      price: input.price ?? null,
      show_price: input.show_price ?? true,
      active: true,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create service: ${error?.message}`);
  }

  return data as Service;
}

/**
 * Updates a service
 */
export async function updateService(
  tenantId: string,
  serviceId: string,
  input: UpdateServiceInput
): Promise<Service> {
  const { data, error } = await supabaseAdmin
    .from('services')
    .update(input)
    .eq('tenant_id', tenantId)
    .eq('id', serviceId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to update service: ${error?.message}`);
  }

  return data as Service;
}

/**
 * Deletes a service (soft delete by setting active = false)
 */
export async function deleteService(
  tenantId: string,
  serviceId: string
): Promise<void> {
  // Check if service has any confirmed slots
  const { data: slots } = await supabaseAdmin
    .from('slots')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('service_id', serviceId)
    .eq('status', 'CONFIRMED')
    .gte('start_time', new Date().toISOString())
    .limit(1);

  if (slots && slots.length > 0) {
    throw new Error('Cannot delete service with future confirmed bookings');
  }

  // Soft delete by deactivating
  const { error } = await supabaseAdmin
    .from('services')
    .update({ active: false })
    .eq('tenant_id', tenantId)
    .eq('id', serviceId);

  if (error) {
    throw new Error(`Failed to delete service: ${error.message}`);
  }
}

/**
 * Restores a soft-deleted service (sets active = true)
 */
export async function restoreService(
  tenantId: string,
  serviceId: string
): Promise<Service> {
  const { data, error } = await supabaseAdmin
    .from('services')
    .update({ active: true })
    .eq('tenant_id', tenantId)
    .eq('id', serviceId)
    .is('deleted_at', null) // Can only restore if not permanently deleted
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to restore service: ${error?.message}`);
  }

  return data as Service;
}

/**
 * Permanently deletes a service (sets deleted_at timestamp)
 * Only works on already soft-deleted services (active = false)
 */
export async function permanentDeleteService(
  tenantId: string,
  serviceId: string
): Promise<void> {
  // Verify service is already soft-deleted
  const { data: service } = await supabaseAdmin
    .from('services')
    .select('active')
    .eq('tenant_id', tenantId)
    .eq('id', serviceId)
    .is('deleted_at', null)
    .single();

  if (!service) {
    throw new Error('Service not found');
  }

  if (service.active) {
    throw new Error('Cannot permanently delete an active service. Soft-delete it first.');
  }

  // Mark as permanently deleted
  const { error } = await supabaseAdmin
    .from('services')
    .update({ deleted_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('id', serviceId);

  if (error) {
    throw new Error(`Failed to permanently delete service: ${error.message}`);
  }
}
