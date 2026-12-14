// =============================================================================
// Payment Service (optional online payment via Paymove)
// The booking always exists (CONFIRMED); payment_status only tracks the payment:
//   NONE -> PENDING -> PAID | FAILED, and FAILED -> PAID (customer paid late).
// PAID is final: a late/duplicate CANCELED/ERROR event must never overwrite it.
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import {
  createPayment,
  getPaymentStatus,
  isPaymoveConfigured,
  isValidPolishIban,
  toGrosze,
} from '../lib/paymove.js';
import { getBooking } from './booking.service.js';
import { getTenant } from './tenant.service.js';
import * as messenger from './bot-messenger.service.js';
import type { BookingWithDetails, Service, Tenant } from '@slotbot/shared';

/** How long a customer has to pay before the payment is treated as failed */
export const PAYMENT_TIMEOUT_MIN = 15;
/** A payment Paymove still reports as in progress after this long is given up as well */
const PAYMENT_HARD_LIMIT_MIN = 120;

/** Payment amount for a service in grosze, or null when it has no price (nothing to pay) */
export function getPaymentAmountGrosze(service: Pick<Service, 'price'>): number | null {
  if (service.price == null || service.price <= 0) return null;
  return toGrosze(service.price);
}

/**
 * Online payment is offered only when Paymove is configured on the server, the salon
 * enabled it (with a valid IBAN) and the service has a price.
 */
export function isPaymentOffered(tenant: Tenant, service: Pick<Service, 'price'>): boolean {
  const payments = tenant.settings?.payments;
  return (
    isPaymoveConfigured() &&
    !!payments?.enabled &&
    isValidPolishIban(payments.iban) &&
    getPaymentAmountGrosze(service) !== null
  );
}

/**
 * Creates the Paymove payment for a confirmed booking, stores it as PENDING and
 * returns the checkout URL. Returns null when Paymove fails: the booking stays
 * without online payment (payment_status NONE) and the customer pays at the salon.
 */
export async function startBookingPayment(
  tenant: Tenant,
  booking: BookingWithDetails
): Promise<{ redirectUrl: string; amountGrosze: number } | null> {
  const payments = tenant.settings?.payments;
  const amountGrosze = getPaymentAmountGrosze(booking.slot.service);
  if (!payments || amountGrosze === null || !tenant.fb_page_id) return null;

  try {
    const created = await createPayment({
      externalId: booking.id,
      amountGrosze,
      productName: `${booking.slot.service.name} - ${tenant.name}`,
      returnUrl: `https://m.me/${tenant.fb_page_id}`,
      iban: payments.iban,
      holderName: payments.holderName,
    });

    const { error } = await supabaseAdmin
      .from('bookings')
      .update({
        payment_status: 'PENDING',
        payment_amount_grosze: amountGrosze,
        payment_hash: created.paymentHash,
        payment_started_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenant.id)
      .eq('id', booking.id);

    if (error) throw new Error(error.message);


    return { redirectUrl: created.redirectUrl, amountGrosze };
  } catch (error) {
    console.error(`Failed to start payment for booking ${booking.id}:`, error);
    return null;
  }
}

/**
 * PENDING/FAILED -> PAID. Atomic and idempotent: returns false when the booking was
 * already PAID (duplicate webhook) or is not an online-payment booking.
 */
async function transitionToPaid(bookingId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({ payment_status: 'PAID', payment_paid_at: new Date().toISOString() })
    .eq('id', bookingId)
    .in('payment_status', ['PENDING', 'FAILED'])
    .select('id');

  if (error) throw new Error(`Failed to mark booking paid: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** PENDING -> FAILED. Atomic: never overwrites PAID. */
async function transitionToFailed(bookingId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({ payment_status: 'FAILED' })
    .eq('id', bookingId)
    .eq('payment_status', 'PENDING')
    .select('id');

  if (error) throw new Error(`Failed to mark payment failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

async function loadBookingAndTenant(
  bookingId: string
): Promise<{ booking: BookingWithDetails; tenant: Tenant } | null> {
  const { data } = await supabaseAdmin
    .from('bookings')
    .select('tenant_id')
    .eq('id', bookingId)
    .maybeSingle();
  if (!data) return null;

  const tenant = await getTenant(data.tenant_id);
  if (!tenant) return null;

  const booking = await getBooking(tenant.id, bookingId);
  if (!booking) return null;

  return { booking, tenant };
}

/**
 * Handles a verified Paymove COMPLETED event: marks the booking paid and tells the
 * customer. Safe to call twice (Paymove redelivers); returns true only the first time.
 */
export async function handlePaymentCompleted(bookingId: string): Promise<boolean> {
  const ctx = await loadBookingAndTenant(bookingId);
  if (!ctx) {
    console.warn(`Paymove COMPLETED for unknown booking ${bookingId}`);
    return false;
  }

  if (!(await transitionToPaid(bookingId))) return false;

  if (ctx.tenant.fb_access_token) {
    try {
      await messenger.sendPaymentSuccess(
        ctx.tenant.fb_access_token,
        ctx.booking.customer.psid,
        { ...ctx.booking, payment_status: 'PAID' }
      );
    } catch (error) {
      // The payment is recorded; a failed notification must not make Paymove retry
      console.error(`Failed to send payment success for booking ${bookingId}:`, error);
    }
  }
  return true;
}

/**
 * Handles a Paymove CANCELED/ERROR event or a payment timeout: marks the payment
 * failed and tells the customer to pay at the salon. No-op unless the payment is PENDING.
 */
export async function handlePaymentFailed(bookingId: string): Promise<boolean> {
  const ctx = await loadBookingAndTenant(bookingId);
  if (!ctx) return false;

  if (!(await transitionToFailed(bookingId))) return false;

  if (ctx.tenant.fb_access_token && ctx.booking.status === 'CONFIRMED') {
    try {
      await messenger.sendPaymentFailed(ctx.tenant.fb_access_token, ctx.booking.customer.psid, ctx.booking);
    } catch (error) {
      console.error(`Failed to send payment failure for booking ${bookingId}:`, error);
    }
  }
  return true;
}

/**
 * Cron: resolves payments that stayed PENDING longer than PAYMENT_TIMEOUT_MIN
 * (abandoned checkouts send no event). Asks Paymove first, so a payment whose
 * webhook was lost is still recognised as paid.
 */
export async function processPendingPayments(): Promise<{ paid: number; failed: number }> {
  const cutoff = new Date(Date.now() - PAYMENT_TIMEOUT_MIN * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, payment_hash, payment_started_at')
    .eq('payment_status', 'PENDING')
    .lt('payment_started_at', cutoff)
    .limit(50);

  if (error || !data) {
    console.error('Failed to fetch pending payments:', error);
    return { paid: 0, failed: 0 };
  }

  let paid = 0;
  let failed = 0;

  for (const row of data) {
    try {
      const status = row.payment_hash ? await getPaymentStatus(row.payment_hash) : null;
      if (status === 'COMPLETED') {
        if (await handlePaymentCompleted(row.id)) paid++;
      } else if (
        (status === 'PENDING' || status === 'WAITING_FOR_EXTERNAL_ACTION') &&
        Date.now() - new Date(row.payment_started_at).getTime() < PAYMENT_HARD_LIMIT_MIN * 60 * 1000
      ) {
        // Customer is mid-payment (e.g. confirming in the bank app): check again next run
        continue;
      } else if (await handlePaymentFailed(row.id)) {
        failed++;
      }
    } catch (err) {
      console.error(`Failed to process pending payment of booking ${row.id}:`, err);
    }
  }

  return { paid, failed };
}
