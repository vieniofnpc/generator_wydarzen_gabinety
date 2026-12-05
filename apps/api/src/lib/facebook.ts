// =============================================================================
// Facebook Graph API Client
// =============================================================================

import { FB_GRAPH_API_URL } from '@slotbot/shared';
import type {
  SendMessageRequest,
  MessageContent,
  MessengerUserProfile,
} from '@slotbot/shared';
import { env } from '../config/env.js';
import crypto from 'crypto';

/**
 * Sends a message via Messenger Send API
 */
export async function sendMessage(
  pageAccessToken: string,
  recipientPsid: string,
  message: MessageContent,
  // 'UPDATE' = proactive message inside the 24h standard messaging window.
  // (Message tags such as CONFIRMED_EVENT_UPDATE are rejected by Meta since 2026-04-27.)
  messagingType: 'RESPONSE' | 'UPDATE' = 'RESPONSE'
): Promise<{ message_id: string }> {
  const body: SendMessageRequest = {
    recipient: { id: recipientPsid },
    message,
    messaging_type: messagingType,
  };

  const response = await fetch(`${FB_GRAPH_API_URL}/me/messages?access_token=${pageAccessToken}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    console.error('Facebook Send API error:', error);
    throw new Error(`Facebook API error: ${error.error?.message || 'Unknown error'}`);
  }

  return response.json() as Promise<{ message_id: string }>;
}

// -----------------------------------------------------------------------------
// Utility Messages (template based; allowed outside the 24h window)
// -----------------------------------------------------------------------------

export interface UtilityTemplate {
  name: string;
  language: string;
  /** Body text with {{1}}, {{2}}... placeholders */
  body: string;
  /** Example values (one per placeholder), required by Meta when creating */
  examples: string[];
}

async function graphPost(url: string, payload: unknown): Promise<{ ok: boolean; json: any }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { ok: response.ok, json: await response.json().catch(() => ({})) };
}

/**
 * Creates the Page-owned UTILITY template (idempotent: "already exists" is fine).
 * Requires the page_utility_messaging permission.
 */
export async function ensureUtilityTemplate(
  pageAccessToken: string,
  template: UtilityTemplate
): Promise<void> {
  const { ok, json } = await graphPost(
    `${FB_GRAPH_API_URL}/me/message_templates?access_token=${pageAccessToken}`,
    {
      name: template.name,
      language: template.language,
      category: 'UTILITY',
      components: [
        {
          type: 'BODY',
          text: template.body,
          example: { body_text: [template.examples] },
        },
      ],
    }
  );
  if (!ok) {
    const msg: string = json?.error?.error_user_msg || json?.error?.message || '';
    // Duplicate name/language = template already created earlier
    if (!/already exists|duplicate/i.test(msg)) {
      console.error('Facebook create template error:', json);
      throw new Error(`Facebook template error: ${msg || 'Unknown error'}`);
    }
  }
}

/**
 * Sends a UTILITY template message (works outside the 24h window).
 * If the template does not exist yet it is created once and the send retried.
 */
export async function sendUtilityMessage(
  pageAccessToken: string,
  recipientPsid: string,
  template: UtilityTemplate,
  params: string[]
): Promise<void> {
  const payload = {
    recipient: { id: recipientPsid },
    messaging_type: 'UTILITY',
    template: {
      name: template.name,
      language: { code: template.language },
      components: [
        {
          type: 'body',
          parameters: params.map((text) => ({ type: 'text', text })),
        },
      ],
    },
  };
  const url = `${FB_GRAPH_API_URL}/me/messages?access_token=${pageAccessToken}`;

  let result = await graphPost(url, payload);
  if (!result.ok) {
    await ensureUtilityTemplate(pageAccessToken, template);
    result = await graphPost(url, payload);
  }
  if (!result.ok) {
    console.error('Facebook Utility send error:', result.json);
    throw new Error(`Facebook API error: ${result.json?.error?.message || 'Unknown error'}`);
  }
}

/**
 * Gets user profile from Messenger
 */
export async function getUserProfile(
  pageAccessToken: string,
  psid: string
): Promise<MessengerUserProfile> {
  const response = await fetch(
    `${FB_GRAPH_API_URL}/${psid}?fields=first_name,last_name,profile_pic&access_token=${pageAccessToken}`
  );

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Failed to get user profile: ${error.error?.message}`);
  }

  return response.json() as Promise<MessengerUserProfile>;
}

/**
 * Validates Facebook webhook signature
 */
export function validateWebhookSignature(
  payload: string,
  signature: string | undefined
): boolean {
  if (!signature) return false;

  const expectedSignature = crypto
    .createHmac('sha256', env.FB_APP_SECRET)
    .update(payload)
    .digest('hex');

  const receivedSignature = signature.replace('sha256=', '');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(receivedSignature, 'hex')
    );
  } catch {
    return false;
  }
}

/**
 * Exchanges short-lived token for long-lived token
 */
export async function exchangeToken(shortLivedToken: string): Promise<{
  access_token: string;
  token_type: string;
  expires_in?: number;
}> {
  const url = new URL(`${FB_GRAPH_API_URL}/oauth/access_token`);
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', env.FB_APP_ID);
  url.searchParams.set('client_secret', env.FB_APP_SECRET);
  url.searchParams.set('fb_exchange_token', shortLivedToken);

  const response = await fetch(url.toString());

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Token exchange failed: ${error.error?.message}`);
  }

  return response.json() as Promise<{
    access_token: string;
    token_type: string;
    expires_in?: number;
  }>;
}

/**
 * Gets page access token from user access token
 */
export async function getPageAccessToken(
  userAccessToken: string,
  pageId: string
): Promise<string> {
  const response = await fetch(
    `${FB_GRAPH_API_URL}/${pageId}?fields=access_token&access_token=${userAccessToken}`
  );

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Failed to get page access token: ${error.error?.message}`);
  }

  const data = await response.json() as { access_token: string };
  return data.access_token;
}

/**
 * Sets up Messenger profile (Get Started button, persistent menu)
 */
export async function setupMessengerProfile(pageAccessToken: string): Promise<void> {
  // Set Get Started button
  await fetch(`${FB_GRAPH_API_URL}/me/messenger_profile?access_token=${pageAccessToken}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      get_started: {
        payload: 'GET_STARTED',
      },
    }),
  });

  // Set Persistent Menu
  await fetch(`${FB_GRAPH_API_URL}/me/messenger_profile?access_token=${pageAccessToken}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      persistent_menu: [
        {
          locale: 'default',
          composer_input_disabled: false,
          call_to_actions: [
            {
              type: 'postback',
              title: '📅 Zarezerwuj wizytę',
              payload: 'BOOK_START',
            },
            {
              type: 'postback',
              title: '📋 Moje wizyty',
              payload: 'BOOK_MANAGE',
            },
          ],
        },
      ],
    }),
  });
}

/**
 * Subscribes a page to the app webhook (required for Messenger events).
 * Must be called when a salon connects their Facebook page.
 */
export async function subscribePageToWebhook(
  pageId: string,
  pageAccessToken: string
): Promise<void> {
  const response = await fetch(
    `${FB_GRAPH_API_URL}/${pageId}/subscribed_apps?access_token=${pageAccessToken}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscribed_fields: ['messages', 'messaging_postbacks'],
      }),
    }
  );

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Failed to subscribe page to webhook: ${error.error?.message}`);
  }
}

/**
 * Replies to a comment with a private message
 */
export async function replyToComment(
  pageAccessToken: string,
  commentId: string,
  message: string
): Promise<void> {
  await fetch(`${FB_GRAPH_API_URL}/${commentId}/private_replies?access_token=${pageAccessToken}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
}
