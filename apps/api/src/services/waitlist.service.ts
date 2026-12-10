// =============================================================================
// Waitlist Service
// "Powiadom mnie o wolnych terminach" - customers sign up when there are no
// free slots. Messenger only lets us message first within 24h of the
// customer's last message, so:
//   - a slot appears within the window  -> we notify the customer
//   - 23h after her last message        -> we warn her the window is closing
//   - 24h after her last message        -> the entry expires (salon still sees it)
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import { getTenant } from './tenant.service.js';
import { getAvailableSlots, getAvailableDays, uniqueByStart } from './slot.service.js';
import { setSlotSelection } from './bot-state.service.js';
import * as messenger from './bot-messenger.service.js';
import {
  MESSENGER_WINDOW_HOURS,
  WAITLIST_WARNING_AFTER_HOURS,
  BOOKING_HORIZON_DAYS,
  getZonedDateString,
} from '@slotbot/shared';
import type {
  WaitlistEntry,
  WaitlistEntryWithDetails,
  WaitlistStatus,
} from '@slotbot/shared';

const HOUR_MS = 60 * 60 * 1000;

function windowExpiresAt(lastMessageAt: string): Date {
  return new Date(new Date(lastMessageAt).getTime() + MESSENGER_WINDOW_HOURS * HOUR_MS);
}

/**
 * Records the customer's latest message (resets the 24h messaging window)
 */
export async function touchCustomerWindow(tenantId: string, psid: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('customers')
    .update({ last_message_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('psid', psid);

  if (error) {
    console.error('Failed to update customer last_message_at:', error.message);
  }
}

/**
 * Adds (or refreshes) a waitlist entry. Returns the end of the messaging window.
 * serviceId = null means "any service".
 */
export async function joinWaitlist(
  tenantId: string,
  customerId: string,
  psid: string,
  serviceId: string | null,
  staffId: string | null
): Promise<{ windowEnd: Date }> {
  // Joining is itself a customer message: the window restarts now
  const now = new Date();
  await touchCustomerWindow(tenantId, psid);

  let query = supabaseAdmin
    .from('waitlist_entries')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('status', 'WAITING');
  // Staff is deliberately ignored here: re-subscribing from the "window closing"
  // message carries only the service, and must refresh the existing entry.
  query = serviceId ? query.eq('service_id', serviceId) : query.is('service_id', null);
  const { data: existing } = await query.limit(1).maybeSingle();

  if (existing) {
    // Re-subscribing: allow another window warning later
    await supabaseAdmin
      .from('waitlist_entries')
      .update({ window_warning_sent_at: null })
      .eq('id', existing.id);
  } else {
    const { error } = await supabaseAdmin.from('waitlist_entries').insert({
      tenant_id: tenantId,
      customer_id: customerId,
      psid,
      service_id: serviceId,
      staff_id: staffId,
    });

    if (error) {
      throw new Error(`Failed to join waitlist: ${error.message}`);
    }

  }

  return { windowEnd: new Date(now.getTime() + MESSENGER_WINDOW_HOURS * HOUR_MS) };
}

/**
 * Lists waitlist entries for the salon panel (newest first)
 */
export async function getWaitlist(
  tenantId: string,
  status?: WaitlistStatus
): Promise<WaitlistEntryWithDetails[]> {
  let query = supabaseAdmin
    .from('waitlist_entries')
    .select(
      '*, customer:customers(first_name, phone, last_message_at), service:services(name), staff:staff(name)'
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get waitlist: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const customer = row.customer as { first_name: string; phone: string | null; last_message_at: string };
    return {
      ...(row as WaitlistEntry),
      customer,
      service: row.service as { name: string } | null,
      staff: row.staff as { name: string } | null,
      window_expires_at: windowExpiresAt(customer.last_message_at).toISOString(),
    };
  });
}

/**
 * Salon marks an entry as contacted / cancelled
 */
export async function updateWaitlistStatus(
  tenantId: string,
  entryId: string,
  status: 'CONTACTED' | 'CANCELLED'
): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('waitlist_entries')
    .update({ status, closed_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('id', entryId)
    .in('status', ['WAITING', 'NOTIFIED', 'EXPIRED'])
    .select('id');

  if (error) {
    throw new Error(`Failed to update waitlist entry: ${error.message}`);
  }

  return (data?.length ?? 0) > 0;
}

/**
 * Finds the service to offer for an entry: its own service, or - for "any
 * service" entries - the service of the earliest FREE slot in the booking horizon.
 */
async function findServiceWithFreeSlots(
  entry: WaitlistEntry
): Promise<{ serviceId: string; serviceName: string } | null> {
  const now = new Date();
  const maxDate = new Date(now.getTime() + BOOKING_HORIZON_DAYS * 24 * HOUR_MS);

  let query = supabaseAdmin
    .from('slots')
    .select('service_id, service:services!inner(name, active, deleted_at)')
    .eq('tenant_id', entry.tenant_id)
    .eq('status', 'FREE')
    .eq('service.active', true)
    .is('service.deleted_at', null)
    .gte('start_time', now.toISOString())
    .lte('start_time', maxDate.toISOString())
    .order('start_time')
    .limit(1);

  if (entry.service_id) query = query.eq('service_id', entry.service_id);
  if (entry.staff_id) query = query.eq('staff_id', entry.staff_id);

  const { data, error } = await query;
  if (error) {
    console.error('Waitlist slot lookup failed:', error.message);
    return null;
  }

  const row = data?.[0] as unknown as
    | { service_id: string; service: { name: string } | { name: string }[] }
    | undefined;
  if (!row) return null;

  const service = Array.isArray(row.service) ? row.service[0] : row.service;
  return { serviceId: row.service_id, serviceName: service?.name ?? '' };
}

/**
 * CRON step: notify, warn or expire WAITING entries
 */
export async function processWaitlist(): Promise<{
  notified: number;
  warned: number;
  expired: number;
}> {
  const result = { notified: 0, warned: 0, expired: 0 };

  const { data: entries, error } = await supabaseAdmin
    .from('waitlist_entries')
    .select('*, customer:customers(last_message_at)')
    .eq('status', 'WAITING')
    .order('created_at')
    .limit(500);

  if (error) {
    console.error('Failed to load waitlist:', error.message);
    return result;
  }

  const tenantCache = new Map<string, Awaited<ReturnType<typeof getTenant>>>();
  const now = Date.now();

  for (const row of entries ?? []) {
    const entry = row as WaitlistEntry & { customer: { last_message_at: string } };

    try {
      const lastMessageAt = new Date(entry.customer.last_message_at).getTime();
      const windowEnd = lastMessageAt + MESSENGER_WINDOW_HOURS * HOUR_MS;

      // 1. Window closed: we may not message her anymore
      if (now >= windowEnd) {
        await supabaseAdmin
          .from('waitlist_entries')
          .update({ status: 'EXPIRED', closed_at: new Date().toISOString() })
          .eq('id', entry.id);
        result.expired++;
        continue;
      }

      if (!tenantCache.has(entry.tenant_id)) {
        tenantCache.set(entry.tenant_id, await getTenant(entry.tenant_id));
      }
      const tenant = tenantCache.get(entry.tenant_id);
      if (!tenant?.fb_access_token) continue;

      // 2. A slot is free: notify inside the window
      const match = await findServiceWithFreeSlots(entry);
      if (match) {
        const days = await getAvailableDays(
          entry.tenant_id,
          match.serviceId,
          entry.staff_id
        );
        if (days.length > 0) {
          // Remember service/staff so the day/hour buttons work like in a normal booking
          await setSlotSelection(entry.tenant_id, entry.psid, match.serviceId, entry.staff_id);
          const singleDaySlots =
            days.length === 1
              ? uniqueByStart(
                  await getAvailableSlots(entry.tenant_id, match.serviceId, entry.staff_id, 1000)
                ).filter((s) => getZonedDateString(new Date(s.start_time)) === days[0].date)
              : [];
          await messenger.sendWaitlistSlotsAvailable(
            tenant.fb_access_token,
            entry.psid,
            match.serviceName,
            days,
            singleDaySlots
          );
          await supabaseAdmin
            .from('waitlist_entries')
            .update({
              status: 'NOTIFIED',
              notified_at: new Date().toISOString(),
              closed_at: new Date().toISOString(),
            })
            .eq('id', entry.id);
          result.notified++;
          continue;
        }
      }

      // 3. No slot yet and the window is about to close: warn once
      const warnAt = lastMessageAt + WAITLIST_WARNING_AFTER_HOURS * HOUR_MS;
      if (now >= warnAt && !entry.window_warning_sent_at) {
        let serviceName: string | null = null;
        if (entry.service_id) {
          const { data: service } = await supabaseAdmin
            .from('services')
            .select('name')
            .eq('id', entry.service_id)
            .single();
          serviceName = service?.name ?? null;
        }
        await messenger.sendWaitlistWindowClosing(
          tenant.fb_access_token,
          entry.psid,
          serviceName,
          entry.service_id,
          tenant.phone
        );
        await supabaseAdmin
          .from('waitlist_entries')
          .update({ window_warning_sent_at: new Date().toISOString() })
          .eq('id', entry.id);
        result.warned++;
      }
    } catch (err) {
      console.error(`Waitlist entry ${entry.id} failed:`, err);
    }
  }

  return result;
}
