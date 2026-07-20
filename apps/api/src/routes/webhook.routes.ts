// =============================================================================
// Facebook Webhook Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { env } from '../config/env.js';
import {
  validateFacebookSignature,
  isMessageProcessed,
  markMessageProcessed,
} from '../middleware/webhook.js';
import { handleMessengerEvent } from '../services/bot-handler.service.js';
import type { MessengerWebhookEvent } from '@slotbot/shared';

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
  // captured globally by the custom content-type parser in index.ts, not via
  // route config.
  fastify.post('/messenger', {
    preHandler: validateFacebookSignature,
  }, async (request, reply) => {
    console.log('[WEBHOOK] POST /messenger received');
    console.log('[WEBHOOK] Body:', JSON.stringify(request.body, null, 2));

    const body = request.body as MessengerWebhookEvent;

    // Must respond 200 immediately (Facebook requirement)
    reply.send('EVENT_RECEIVED');

    // Process events asynchronously
    if (body.object !== 'page') {
      console.log('[WEBHOOK] Ignoring non-page object:', body.object);
      return;
    }

    for (const entry of body.entry) {
      const pageId = entry.id;

      // Handle messaging events
      if (entry.messaging) {
        for (const event of entry.messaging) {
          const senderPsid = event.sender.id;

          // Idempotency check
          const messageId = event.message?.mid || event.postback?.mid || `${event.timestamp}`;
          if (isMessageProcessed(messageId)) {
            console.log(`Skipping duplicate message: ${messageId}`);
            continue;
          }
          markMessageProcessed(messageId);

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
  });
};
