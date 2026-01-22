// =============================================================================
// Customer Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type { Customer, CreateCustomerInput } from '@slotbot/shared';
import { logActivity } from './activity.service.js';

/**
 * Gets all customers for a tenant
 */
export async function getCustomers(tenantId: string): Promise<Customer[]> {
  const { data, error } = await supabaseAdmin
    .from('customers')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to get customers: ${error.message}`);
  }

  return data as Customer[];
}

/**
 * Gets a customer by ID
 */
export async function getCustomer(
  tenantId: string,
  customerId: string
): Promise<Customer | null> {
  const { data, error } = await supabaseAdmin
    .from('customers')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', customerId)
    .single();

  if (error) return null;

  return data as Customer;
}

/**
 * Gets a customer by PSID (Messenger ID)
 */
export async function getCustomerByPsid(
  tenantId: string,
  psid: string
): Promise<Customer | null> {
  const { data, error } = await supabaseAdmin
    .from('customers')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('psid', psid)
    .single();

  if (error) return null;

  return data as Customer;
}

/**
 * Creates or updates a customer from Messenger
 */
export async function upsertCustomer(
  tenantId: string,
  input: CreateCustomerInput
): Promise<Customer> {
  // Check if customer exists
  const existing = await getCustomerByPsid(tenantId, input.psid);

  if (existing) {
    // Update first_name if changed
    if (existing.first_name !== input.first_name) {
      const { data, error } = await supabaseAdmin
        .from('customers')
        .update({ first_name: input.first_name })
        .eq('id', existing.id)
        .select()
        .single();

      if (error) {
        throw new Error(`Failed to update customer: ${error.message}`);
      }

      return data as Customer;
    }
    return existing;
  }

  // Create new customer
  const { data, error } = await supabaseAdmin
    .from('customers')
    .insert({
      tenant_id: tenantId,
      psid: input.psid,
      first_name: input.first_name,
      phone: input.phone ?? null,
      email: input.email ?? null,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create customer: ${error?.message}`);
  }

  // Log activity
  await logActivity(tenantId, data.id, 'CUSTOMER_CREATED', {
    psid: input.psid,
    first_name: input.first_name,
  });

  return data as Customer;
}

/**
 * Updates customer contact info
 */
export async function updateCustomerContact(
  tenantId: string,
  customerId: string,
  data: { phone?: string; email?: string }
): Promise<Customer> {
  const { data: updated, error } = await supabaseAdmin
    .from('customers')
    .update(data)
    .eq('tenant_id', tenantId)
    .eq('id', customerId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(`Failed to update customer: ${error?.message}`);
  }

  return updated as Customer;
}

/**
 * Deletes a customer (for GDPR compliance)
 */
export async function deleteCustomer(
  tenantId: string,
  customerId: string
): Promise<void> {
  // First, cancel all active bookings
  const { data: bookings } = await supabaseAdmin
    .from('bookings')
    .select('id, slot_id')
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('status', 'CONFIRMED');

  if (bookings && bookings.length > 0) {
    // Cancel bookings
    await supabaseAdmin
      .from('bookings')
      .update({ status: 'CANCELLED', cancelled_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId);

    // Release slots
    const slotIds = bookings.map((b) => b.slot_id);
    await supabaseAdmin
      .from('slots')
      .update({ status: 'FREE', locked_by_psid: null, lock_expires_at: null })
      .in('id', slotIds);
  }

  // Delete customer state
  const customer = await getCustomer(tenantId, customerId);
  if (customer) {
    await supabaseAdmin
      .from('customer_state')
      .delete()
      .eq('psid', customer.psid);
  }

  // Delete activity logs (anonymize)
  await supabaseAdmin
    .from('activity_log')
    .update({ customer_id: null, details: { anonymized: true } })
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId);

  // Delete customer
  const { error } = await supabaseAdmin
    .from('customers')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('id', customerId);

  if (error) {
    throw new Error(`Failed to delete customer: ${error.message}`);
  }
}
