// =============================================================================
// Facebook Webhook Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { env } from '../config/env.js';
import {
  validateFacebookSignature,
  claimWebhookEvent,
} from '../middleware/webhook.js';
import { handleMessengerEvent } from '../services/bot-handler.service.js';
import { verifyWebhookSignature } from '../lib/paymove.js';
import { handlePaymentCompleted, handlePaymentFailed } from '../services/payment.service.js';
import type { MessengerWebhookEvent } from '@slotbot/shared';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  // Webhook verification (GET request from Facebook)
  fastify.get('/messenger', async (request, reply) => {
    const query = request.query as {
      'hub.mode'?: string;
      'hub.verify_token'?: string;
      'hub.challenge'?: string;
    };

    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];

    if (mode === 'subscribe' && token === env.FB_VERIFY_TOKEN) {
      console.log('Webhook verified successfully');
      return reply.send(challenge);
    }

    console.warn('Webhook verification failed');
    return reply.status(403).send('Verification failed');
  });

  // Webhook events (POST from Facebook)
  // Raw body (needed for signature validation in validateFacebookSignature) is
  // captured globally by the custom content-type parser in app.ts, not via
  // route config.
  fastify.post('/messenger', {
    preHandler: validateFacebookSignature,
  }, async (request, reply) => {
    const body = request.body as MessengerWebhookEvent;

    // Serverless: the function may be frozen right after the response is sent,
    // so events are processed BEFORE replying (Facebook allows ~20s).
    if (body.object !== 'page') {
      console.log('[WEBHOOK] Ignoring non-page object:', body.object);
      return reply.send('EVENT_RECEIVED');
    }

    for (const entry of body.entry) {
      const pageId = entry.id;

      // Handle messaging events
      if (entry.messaging) {
        for (const event of entry.messaging) {
          const senderPsid = event.sender.id;

          // Idempotency check
          const messageId = event.message?.mid || event.postback?.mid || `${event.timestamp}`;
          if (!(await claimWebhookEvent(`${pageId}:${senderPsid}:${messageId}`))) {
            console.log(`Skipping duplicate message: ${messageId}`);
            continue;
          }

          try {
            // Determine event type and extract data
            if (event.postback) {
              await handleMessengerEvent(pageId, senderPsid, {
                type: 'postback',
                payload: event.postback.payload,
              });
            } else if (event.message?.quick_reply) {
              await handleMessengerEvent(pageId, senderPsid, {
                type: 'postback',
                quickReplyPayload: event.message.quick_reply.payload,
              });
            } else if (event.message?.text) {
              await handleMessengerEvent(pageId, senderPsid, {
                type: 'message',
                text: event.message.text,
              });
            } else if (event.optin) {
              await handleMessengerEvent(pageId, senderPsid, {
                type: 'optin',
                ref: event.optin.ref,
              });
            }
          } catch (error) {
            console.error('Error processing messenger event:', error);
          }
        }
      }

      // Handle comment events (for auto-reply feature)
      if (entry.changes) {
        for (const change of entry.changes) {
          if (change.field === 'feed' && change.value?.item === 'comment') {
            // Handle comment - send private reply
            // This is handled separately if needed
            console.log('Comment received:', change.value.comment_id);
          }
        }
      }
    }

    return reply.send('EVENT_RECEIVED');
  });

  // Paymove payment events (TRANSACTION webhook). The signature header, not the
  // redirect back to the chat, is the only proof of payment.
  fastify.post('/paymove', async (request, reply) => {
    const secret = env.PAYMOVE_WEBHOOK_SECRET;
    const rawBody = (request as any).rawBody as Buffer | string | undefined;

    if (!secret || !rawBody) {
      return reply.status(400).send({ success: false, error: { code: 'NOT_CONFIGURED' } });
    }

    const signature = request.headers['x-paymove-signature'] as string | undefined;
    if (!verifyWebhookSignature(rawBody.toString(), signature, secret)) {
      console.warn('Invalid Paymove webhook signature received');
      return reply.status(401).send({ success: false, error: { code: 'INVALID_SIGNATURE' } });
    }

    const body = request.body as {
      type?: string;
      status?: string;
      externalId?: string;
    };

    // externalId is the booking id we sent when creating the payment
    const bookingId = body.externalId;
    if (!bookingId || !UUID_RE.test(bookingId)) {
      // Not ours (or malformed): acknowledge so Paymove does not retry
      return reply.status(200).send('OK');
    }

    try {
      // Paymove can send a REFUND event type too; only payments change the booking
      if (body.type === undefined || body.type === 'PAYMENT') {
        if (body.status === 'COMPLETED') {
          await handlePaymentCompleted(bookingId);
        } else if (body.status === 'CANCELED' || body.status === 'ERROR') {
          await handlePaymentFailed(bookingId);
        }
      }
    } catch (error) {
      console.error('Paymove webhook processing failed:', error);
      // 5xx makes Paymove retry; the handlers are idempotent
      return reply.status(500).send({ success: false });
    }

    // Must equal the webhook's expectedCode (200); the body is not inspected
    return reply.status(200).send('OK');
  });
};
