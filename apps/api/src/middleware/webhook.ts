// =============================================================================
// Webhook Signature Validation Middleware
// =============================================================================

import type { FastifyRequest, FastifyReply } from 'fastify';
import { validateWebhookSignature } from '../lib/facebook.js';

/**
 * Middleware to validate Facebook webhook signature
 */
export async function validateFacebookSignature(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  console.log('[WEBHOOK] Signature validation started');
  const signature = request.headers['x-hub-signature-256'] as string | undefined;
  const rawBody = (request as any).rawBody;
  console.log('[WEBHOOK] Has signature:', !!signature, '| Has rawBody:', !!rawBody);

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

// Store processed message IDs for idempotency (in-memory, clears on restart)
const processedMessages = new Set<string>();
const MAX_PROCESSED_SIZE = 10000;

/**
 * Checks if a message has already been processed (idempotency)
 */
export function isMessageProcessed(messageId: string): boolean {
  return processedMessages.has(messageId);
}

/**
 * Marks a message as processed
 */
export function markMessageProcessed(messageId: string): void {
  // Prevent memory leak by clearing old entries
  if (processedMessages.size >= MAX_PROCESSED_SIZE) {
    const entries = Array.from(processedMessages);
    entries.slice(0, MAX_PROCESSED_SIZE / 2).forEach((id) => processedMessages.delete(id));
  }
  processedMessages.add(messageId);
}
