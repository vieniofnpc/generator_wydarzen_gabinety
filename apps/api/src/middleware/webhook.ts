// =============================================================================
// Webhook Signature Validation Middleware
// =============================================================================

import type { FastifyRequest, FastifyReply } from 'fastify';
import { validateWebhookSignature } from '../lib/facebook.js';
import { supabaseAdmin } from '../lib/supabase.js';

/**
 * Middleware to validate Facebook webhook signature
 */
export async function validateFacebookSignature(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const signature = request.headers['x-hub-signature-256'] as string | undefined;
  const rawBody = (request as any).rawBody;

  if (!rawBody) {
    return reply.status(400).send({
      success: false,
      error: { code: 'MISSING_BODY', message: 'Request body is required' },
    });
  }

  const isValid = validateWebhookSignature(rawBody.toString(), signature);

  if (!isValid) {
    console.warn('Invalid webhook signature received');
    return reply.status(403).send({
      success: false,
      error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' },
    });
  }
}

/**
 * Atomically claims a webhook event for processing (idempotency shared across
 * serverless instances). Returns true if this call is the first to see the
 * event, false if it was already processed.
 */
export async function claimWebhookEvent(eventId: string): Promise<boolean> {
  const { error } = await supabaseAdmin
    .from('processed_webhook_events')
    .insert({ event_id: eventId });

  if (!error) return true;
  // 23505 = unique_violation -> duplicate delivery
  if (error.code === '23505') return false;

  // On unexpected DB errors prefer processing (possible duplicate) over dropping
  console.error('Webhook idempotency check failed:', error.message);
  return true;
}
