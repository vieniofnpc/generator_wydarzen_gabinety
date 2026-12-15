// =============================================================================
// Scheduler Service
// Handles CRON jobs: lock cleanup, reminders
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import { cleanupExpiredLocks } from './slot.service.js';
import { markCompletedBookings } from './booking.service.js';
import { sendReminder } from './bot-messenger.service.js';
import { generateSlotsFromTemplates } from './schedule-template.service.js';
import { processWaitlist } from './waitlist.service.js';
import { processPendingPayments } from './payment.service.js';
import type { BookingWithDetails } from '@slotbot/shared';

/**
 * Main scheduler function - called by CRON every 5 minutes
 */
export async function runScheduledTasks(): Promise<{
  locksCleanedUp: number;
  remindersSent: number;
  slotsGenerated: number;
  bookingsCompleted: number;
  waitlist: { notified: number; warned: number; expired: number };
  payments: { paid: number; failed: number };
  errors: string[];
}> {
  const errors: string[] = [];
  let payments = { paid: 0, failed: 0 };
  let locksCleanedUp = 0;
  let remindersSent = 0;
  let slotsGenerated = 0;
  let bookingsCompleted = 0;
  let waitlist = { notified: 0, warned: 0, expired: 0 };

  try {
    // 1. Clean up expired locks
    locksCleanedUp = await cleanupExpiredLocks();
    console.log(`Cleaned up ${locksCleanedUp} expired locks`);

    // 1a. Bookings whose slot has ended become COMPLETED
    try {
      bookingsCompleted = await markCompletedBookings();
      console.log(`Marked ${bookingsCompleted} bookings as completed`);
    } catch (completeError) {
      // Must not block reminders and the other tasks below
      errors.push(completeError instanceof Error ? completeError.message : 'Unknown error');
      console.error('Failed to mark bookings as completed:', completeError);
    }

    // 1a'. Online payments nobody finished: ask Paymove, then mark paid or failed
    try {
      payments = await processPendingPayments();
      console.log('Pending payments processed:', payments);
    } catch (paymentError) {
      // Must not block reminders and the other tasks below
      errors.push(paymentError instanceof Error ? paymentError.message : 'Unknown error');
      console.error('Failed to process pending payments:', paymentError);
    }

    // 1b. Purge old webhook idempotency records (keep 2 days)
    await supabaseAdmin
      .from('processed_webhook_events')
      .delete()
      .lt('created_at', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString());

    // 2. Send expired lock notifications
    await sendExpiredLockNotifications();

    // 3. Send 24h reminders
    const sent24h = await send24hReminders();
    remindersSent += sent24h;
    console.log(`Sent ${sent24h} 24h reminders`);

    // 4. Send 2h reminders (for tenants that have it enabled)
    const sent2h = await send2hReminders();
    remindersSent += sent2h;
    console.log(`Sent ${sent2h} 2h reminders`);

    // 5. Roll forward slots generated from recurring schedule templates
    const templateResult = await generateSlotsFromTemplates();
    slotsGenerated = templateResult.generated;
    errors.push(...templateResult.errors);
    console.log(`Generated ${slotsGenerated} slots from schedule templates`);

    // 6. Waitlist: notify (slot free), warn (window closing) or expire entries
    waitlist = await processWaitlist();
    console.log('Waitlist processed:', waitlist);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    errors.push(errorMessage);
    console.error('Scheduler error:', error);
  }

  return { locksCleanedUp, remindersSent, slotsGenerated, bookingsCompleted, waitlist, payments, errors };
}

/**
 * Sends notifications to users whose locks expired
 *
 * Not implemented: cleanupExpiredLocks() already clears locked_by_psid once a
 * lock expires, so there's no reliable way to query "recently expired locks"
 * here without tracking expirations separately (e.g. via activity_log). For
 * now, we rely on lock cleanup and the state machine to handle this implicitly.
 */
async function sendExpiredLockNotifications(): Promise<void> {
  // Intentional no-op for now — see doc comment above.
}

/**
 * Sends 24h reminders
 */
async function send24hReminders(): Promise<number> {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const in24hMinus5min = new Date(in24h.getTime() - 5 * 60 * 1000);
  const in24hPlus5min = new Date(in24h.getTime() + 5 * 60 * 1000);

  // Get bookings due in ~24h that haven't received reminder
  // Note: the `slot` relation must use `!inner` so filtering on `slot.start_time`
  // restricts the top-level `bookings` rows (PostgREST only applies embedded-resource
  // filters to the parent query when the join is inner).
  const { data: bookings, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      *,
      customer:customers(*),
      slot:slots!inner(*, service:services(*), staff:staff(*)),
      tenant:tenants(*)
    `)
    .eq('status', 'CONFIRMED')
    .gte('slot.start_time', in24hMinus5min.toISOString())
    .lte('slot.start_time', in24hPlus5min.toISOString());

  if (error || !bookings) {
    console.error('Failed to fetch bookings for 24h reminder:', error);
    return 0;
  }

  let sent = 0;

  for (const booking of bookings as unknown as Array<BookingWithDetails & { tenant: any }>) {
    try {
      const tenant = booking.tenant;

      // Check if 24h reminder is enabled for this tenant
      if (!tenant.settings?.notifications?.reminder24h) {
        continue;
      }

      // Check if reminder was already sent (using activity_log).
      // Use ->> (text extraction) rather than -> (jsonb) so the comparison
      // is against a plain string; -> compares jsonb and would require the
      // filter value to be JSON-encoded (quoted), which supabase-js does not do here.
      const { data: existingLog } = await supabaseAdmin
        .from('activity_log')
        .select('id')
        .eq('tenant_id', tenant.id)
        .eq('action', 'REMINDER_SENT')
        .eq('details->>booking_id', booking.id)
        .eq('details->>type', '24h')
        .maybeSingle();

      if (existingLog) {
        continue; // Already sent
      }

      // Send reminder
      if (tenant.fb_access_token) {
        await sendReminder(
          tenant.fb_access_token,
          booking.customer.psid,
          booking,
          tenant
        );

        // Log that reminder was sent
        await supabaseAdmin.from('activity_log').insert({
          tenant_id: tenant.id,
          customer_id: booking.customer_id,
          action: 'REMINDER_SENT',
          details: { booking_id: booking.id, type: '24h' },
        });

        sent++;
      }
    } catch (error) {
      console.error(`Failed to send 24h reminder for booking ${booking.id}:`, error);
    }
  }

  return sent;
}

/**
 * Sends 2h reminders (for tenants that have it enabled)
 */
async function send2hReminders(): Promise<number> {
  const now = new Date();
  const in2h = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const in2hMinus5min = new Date(in2h.getTime() - 5 * 60 * 1000);
  const in2hPlus5min = new Date(in2h.getTime() + 5 * 60 * 1000);

  const { data: bookings, error } = await supabaseAdmin
    .from('bookings')
    .select(`
      *,
      customer:customers(*),
      slot:slots!inner(*, service:services(*), staff:staff(*)),
      tenant:tenants(*)
    `)
    .eq('status', 'CONFIRMED')
    .gte('slot.start_time', in2hMinus5min.toISOString())
    .lte('slot.start_time', in2hPlus5min.toISOString());

  if (error || !bookings) {
    console.error('Failed to fetch bookings for 2h reminder:', error);
    return 0;
  }

  let sent = 0;

  for (const booking of bookings as unknown as Array<BookingWithDetails & { tenant: any }>) {
    try {
      const tenant = booking.tenant;

      // Check if 2h reminder is enabled
      if (!tenant.settings?.notifications?.reminder2h) {
        continue;
      }

      // Check if already sent (see note in send24hReminders on ->> vs ->)
      const { data: existingLog } = await supabaseAdmin
        .from('activity_log')
        .select('id')
        .eq('tenant_id', tenant.id)
        .eq('action', 'REMINDER_SENT')
        .eq('details->>booking_id', booking.id)
        .eq('details->>type', '2h')
        .maybeSingle();

      if (existingLog) {
        continue;
      }

      // Send reminder
      if (tenant.fb_access_token) {
        await sendReminder(
          tenant.fb_access_token,
          booking.customer.psid,
          booking,
          tenant
        );

        await supabaseAdmin.from('activity_log').insert({
          tenant_id: tenant.id,
          customer_id: booking.customer_id,
          action: 'REMINDER_SENT',
          details: { booking_id: booking.id, type: '2h' },
        });

        sent++;
      }
    } catch (error) {
      console.error(`Failed to send 2h reminder for booking ${booking.id}:`, error);
    }
  }

  return sent;
}
