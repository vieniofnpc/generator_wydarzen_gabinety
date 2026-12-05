// =============================================================================
// Facebook Graph API Client
// =============================================================================

import { FB_GRAPH_API_URL, FB_MESSAGE_TAG_REMINDER } from '@slotbot/shared';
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
  isReminder = false,
  // 'UPDATE' = proactive message inside the 24h standard messaging window
  messagingType?: 'UPDATE'
): Promise<{ message_id: string }> {
  const body: SendMessageRequest = {
    recipient: { id: recipientPsid },
    message,
    messaging_type: isReminder ? 'MESSAGE_TAG' : (messagingType ?? 'RESPONSE'),
    ...(isReminder && { tag: FB_MESSAGE_TAG_REMINDER }),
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
