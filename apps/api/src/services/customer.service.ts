// =============================================================================
// Customer Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type {
  Customer,
  CreateCustomerInput,
  CustomerNote,
  CustomerTag,
  CustomerListItem,
  CustomerVisitStats,
  BookingStatus,
  BookingWithDetails,
} from '@slotbot/shared';
import { logActivity } from './activity.service.js';
import { getBookings } from './booking.service.js';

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

// =============================================================================
// Customer profile: notes, tags and visit counters (salon panel only)
// =============================================================================

export const MAX_TAGS_PER_CUSTOMER = 10;

/**
 * Counts visits by booking status
 */
export function countVisitStats(statuses: BookingStatus[]): CustomerVisitStats {
  const stats: CustomerVisitStats = { completed: 0, no_shows: 0, cancelled: 0, upcoming: 0 };
  for (const status of statuses) {
    if (status === 'COMPLETED') stats.completed++;
    else if (status === 'NO_SHOW') stats.no_shows++;
    else if (status === 'CANCELLED') stats.cancelled++;
    else if (status === 'CONFIRMED') stats.upcoming++;
  }
  return stats;
}

/**
 * Lists customers with tags and visit counters. `search` matches name or phone.
 */
export async function getCustomerList(
  tenantId: string,
  search?: string
): Promise<CustomerListItem[]> {
  const [customers, tagsRes, bookingsRes] = await Promise.all([
    getCustomers(tenantId),
    supabaseAdmin.from('customer_tags').select('customer_id, name').eq('tenant_id', tenantId),
    supabaseAdmin
      .from('bookings')
      .select('customer_id, status, slot:slots(start_time)')
      .eq('tenant_id', tenantId),
  ]);

  if (tagsRes.error) throw new Error(`Failed to get customer tags: ${tagsRes.error.message}`);
  if (bookingsRes.error) throw new Error(`Failed to get bookings: ${bookingsRes.error.message}`);

  const tagsByCustomer = new Map<string, string[]>();
  for (const t of tagsRes.data ?? []) {
    tagsByCustomer.set(t.customer_id, [...(tagsByCustomer.get(t.customer_id) ?? []), t.name]);
  }

  const statusesByCustomer = new Map<string, BookingStatus[]>();
  const lastVisit = new Map<string, string>();
  for (const b of (bookingsRes.data ?? []) as unknown as Array<{
    customer_id: string;
    status: BookingStatus;
    slot: { start_time: string } | null;
  }>) {
    statusesByCustomer.set(b.customer_id, [...(statusesByCustomer.get(b.customer_id) ?? []), b.status]);
    if (b.status !== 'CANCELLED' && b.slot) {
      const prev = lastVisit.get(b.customer_id);
      if (!prev || b.slot.start_time > prev) lastVisit.set(b.customer_id, b.slot.start_time);
    }
  }

  const needle = search?.trim().toLowerCase();
  const digits = needle?.replace(/\D/g, '');

  return customers
    .filter((c) => {
      if (!needle) return true;
      if (c.first_name.toLowerCase().includes(needle)) return true;
      return !!digits && !!c.phone && c.phone.replace(/\D/g, '').includes(digits);
    })
    .map((c) => ({
      id: c.id,
      first_name: c.first_name,
      phone: c.phone,
      created_at: c.created_at,
      tags: (tagsByCustomer.get(c.id) ?? []).sort((a, b) => a.localeCompare(b, 'pl')),
      stats: countVisitStats(statusesByCustomer.get(c.id) ?? []),
      last_visit_at: lastVisit.get(c.id) ?? null,
    }));
}

/**
 * Full profile: customer, notes (newest first), tags, counters and visit history
 */
export async function getCustomerProfile(
  tenantId: string,
  customerId: string
): Promise<{
  customer: Customer;
  notes: CustomerNote[];
  tags: CustomerTag[];
  stats: CustomerVisitStats;
  bookings: BookingWithDetails[];
} | null> {
  const customer = await getCustomer(tenantId, customerId);
  if (!customer) return null;

  const [notesRes, tagsRes, bookings] = await Promise.all([
    supabaseAdmin
      .from('customer_notes')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('customer_tags')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId),
    getBookings(tenantId, { customerId }),
  ]);

  if (notesRes.error) throw new Error(`Failed to get customer notes: ${notesRes.error.message}`);
  if (tagsRes.error) throw new Error(`Failed to get customer tags: ${tagsRes.error.message}`);

  const sorted = [...bookings].sort((a, b) => b.slot.start_time.localeCompare(a.slot.start_time));

  return {
    customer,
    notes: (notesRes.data ?? []) as CustomerNote[],
    tags: ((tagsRes.data ?? []) as CustomerTag[]).sort((a, b) => a.name.localeCompare(b.name, 'pl')),
    stats: countVisitStats(sorted.map((b) => b.status)),
    bookings: sorted,
  };
}

/**
 * Adds a dated note. Throws 'Customer not found' for a customer of another tenant.
 */
export async function addCustomerNote(
  tenantId: string,
  customerId: string,
  body: string
): Promise<CustomerNote> {
  const text = body.trim();
  if (!text) throw new Error('Note is empty');

  if (!(await getCustomer(tenantId, customerId))) throw new Error('Customer not found');

  const { data, error } = await supabaseAdmin
    .from('customer_notes')
    .insert({ tenant_id: tenantId, customer_id: customerId, body: text })
    .select()
    .single();

  if (error || !data) throw new Error(`Failed to add note: ${error?.message}`);
  return data as CustomerNote;
}

export async function deleteCustomerNote(
  tenantId: string,
  customerId: string,
  noteId: string
): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('customer_notes')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('id', noteId)
    .select('id');

  if (error) throw new Error(`Failed to delete note: ${error.message}`);
  if (!data || data.length === 0) throw new Error('Note not found');
}

/**
 * Normalizes a tag name: trimmed, inner whitespace collapsed
 */
export function normalizeTagName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * Adds a tag. "VIP" and "vip" are the same tag: the existing one is returned.
 */
export async function addCustomerTag(
  tenantId: string,
  customerId: string,
  name: string
): Promise<CustomerTag> {
  const tagName = normalizeTagName(name);
  if (!tagName) throw new Error('Tag is empty');
  if (tagName.length > 30) throw new Error('Tag is too long');

  if (!(await getCustomer(tenantId, customerId))) throw new Error('Customer not found');

  const { data: existing, error: listError } = await supabaseAdmin
    .from('customer_tags')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId);

  if (listError) throw new Error(`Failed to get customer tags: ${listError.message}`);

  const tags = (existing ?? []) as CustomerTag[];
  const duplicate = tags.find((t) => t.name.toLowerCase() === tagName.toLowerCase());
  if (duplicate) return duplicate;
  if (tags.length >= MAX_TAGS_PER_CUSTOMER) throw new Error('Too many tags');

  const { data, error } = await supabaseAdmin
    .from('customer_tags')
    .insert({ tenant_id: tenantId, customer_id: customerId, name: tagName })
    .select()
    .single();

  if (error || !data) throw new Error(`Failed to add tag: ${error?.message}`);
  return data as CustomerTag;
}

export async function removeCustomerTag(
  tenantId: string,
  customerId: string,
  tagId: string
): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('customer_tags')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('id', tagId)
    .select('id');

  if (error) throw new Error(`Failed to remove tag: ${error.message}`);
  if (!data || data.length === 0) throw new Error('Tag not found');
}

/**
 * Distinct tags used in the salon (autocomplete suggestions), most used first
 */
export async function getTagSuggestions(tenantId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from('customer_tags')
    .select('name')
    .eq('tenant_id', tenantId);

  if (error) throw new Error(`Failed to get tags: ${error.message}`);

  const counts = new Map<string, { name: string; count: number }>();
  for (const { name } of data ?? []) {
    const key = name.toLowerCase();
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { name, count: 1 });
  }

  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pl'))
    .map((e) => e.name);
}
