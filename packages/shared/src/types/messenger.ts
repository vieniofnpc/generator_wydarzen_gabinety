// =============================================================================
// Facebook Messenger Types
// Based on PRD Sections 6, 7, 8 - Facebook Integration & Messenger Bot
// =============================================================================

// -----------------------------------------------------------------------------
// Webhook Events
// -----------------------------------------------------------------------------

export interface MessengerWebhookEvent {
  object: 'page';
  entry: MessengerEntry[];
}

export interface MessengerEntry {
  id: string; // Page ID
  time: number;
  messaging?: MessengerMessage[];
  changes?: MessengerChange[]; // For comment tracking
}

export interface MessengerMessage {
  sender: { id: string }; // PSID
  recipient: { id: string }; // Page ID
  timestamp: number;
  message?: TextMessage;
  postback?: PostbackMessage;
  optin?: OptinMessage;
}

export interface TextMessage {
  mid: string;
  text: string;
  quick_reply?: {
    payload: string;
  };
}

export interface PostbackMessage {
  mid?: string;
  title: string;
  payload: string;
  referral?: {
    ref: string;
    source: string;
    type: string;
  };
}

export interface OptinMessage {
  ref: string;
  user_ref?: string;
}

export interface MessengerChange {
  field: string;
  value: CommentValue;
}

export interface CommentValue {
  item: 'comment';
  comment_id: string;
  parent_id: string;
  post_id: string;
  from: {
    id: string;
    name: string;
  };
  message: string;
  created_time: number;
}

// -----------------------------------------------------------------------------
// Payloads (postback actions)
// Based on PRD Section 7.4
// -----------------------------------------------------------------------------

export type BotPayload =
  | 'BOOK_START'
  | `SERVICE_${string}`
  | `STAFF_${string}` // id is a staff UUID, or the literal 'ANY' for "no preference"
  | `SLOT_${string}`
  | 'CONFIRM_BOOKING'
  | `PAY_NOW_${string}` // id is a slot UUID: book and pay online
  | `PAY_ONSITE_${string}` // id is a slot UUID: book, pay at the salon
  | 'BOOK_MANAGE'
  | `CANCEL_BOOKING_${string}`
  | 'MORE_SLOTS'
  | `DAYS_${number}` // day picker page offset
  | `DATE_${string}` // YYYY-MM-DD or YYYY-MM-DD_<hour page offset>
  | `WAITLIST_JOIN_${string}` // id is a service UUID, or the literal 'ANY' for any service
  | 'BOOK_DONE' // customer does not want another booking after confirmation
  | 'BACK_TO_MENU'
  | 'GET_STARTED';

export function parsePayload(payload: string): {
  type: string;
  id?: string;
} {
  if (payload.startsWith('SERVICE_')) {
    return { type: 'SERVICE', id: payload.replace('SERVICE_', '') };
  }
  if (payload.startsWith('STAFF_')) {
    return { type: 'STAFF', id: payload.replace('STAFF_', '') };
  }
  if (payload.startsWith('SLOT_')) {
    return { type: 'SLOT', id: payload.replace('SLOT_', '') };
  }
  if (payload.startsWith('PAY_NOW_')) {
    return { type: 'PAY_NOW', id: payload.replace('PAY_NOW_', '') };
  }
  if (payload.startsWith('PAY_ONSITE_')) {
    return { type: 'PAY_ONSITE', id: payload.replace('PAY_ONSITE_', '') };
  }
  if (payload.startsWith('DAYS_')) {
    return { type: 'DAYS', id: payload.replace('DAYS_', '') };
  }
  if (payload.startsWith('DATE_')) {
    return { type: 'DATE', id: payload.replace('DATE_', '') };
  }
  if (payload.startsWith('WAITLIST_JOIN_')) {
    return { type: 'WAITLIST_JOIN', id: payload.replace('WAITLIST_JOIN_', '') };
  }
  if (payload.startsWith('MANAGE_BOOKING_')) {
    return { type: 'MANAGE_BOOKING', id: payload.replace('MANAGE_BOOKING_', '') };
  }
  if (payload.startsWith('RESCHEDULE_')) {
    return { type: 'RESCHEDULE', id: payload.replace('RESCHEDULE_', '') };
  }
  if (payload.startsWith('CANCEL_BOOKING_')) {
    return { type: 'CANCEL_BOOKING', id: payload.replace('CANCEL_BOOKING_', '') };
  }
  return { type: payload };
}

// -----------------------------------------------------------------------------
// Send API Types
// -----------------------------------------------------------------------------

export interface SendMessageRequest {
  recipient: { id: string };
  message: MessageContent;
  messaging_type: 'RESPONSE' | 'UPDATE';
}

export type MessageContent =
  | TextMessageContent
  | QuickReplyMessageContent
  | GenericTemplateContent
  | ButtonTemplateContent;

/** Text with up to 3 buttons in ONE message (text max 640 chars; button title max 20) */
export interface ButtonTemplateContent {
  attachment: {
    type: 'template';
    payload: {
      template_type: 'button';
      text: string;
      buttons: TemplateButton[];
    };
  };
}

export interface TextMessageContent {
  text: string;
}

export interface QuickReplyMessageContent {
  text: string;
  quick_replies: QuickReply[];
}

export interface QuickReply {
  content_type: 'text';
  title: string; // Max 20 chars
  payload: string;
}

export interface GenericTemplateContent {
  attachment: {
    type: 'template';
    payload: {
      template_type: 'generic';
      elements: GenericTemplateElement[];
    };
  };
}

export interface GenericTemplateElement {
  title: string;
  subtitle?: string;
  image_url?: string;
  default_action?: {
    type: 'web_url';
    url: string;
  };
  buttons?: TemplateButton[];
}

export type TemplateButton = WebUrlButton | PostbackButton;

export interface WebUrlButton {
  type: 'web_url';
  url: string;
  title: string;
}

export interface PostbackButton {
  type: 'postback';
  title: string;
  payload: string;
}

// -----------------------------------------------------------------------------
// Messenger Profile Types
// -----------------------------------------------------------------------------

export interface GetStartedButton {
  get_started: {
    payload: 'GET_STARTED';
  };
}

export interface PersistentMenu {
  persistent_menu: Array<{
    locale: 'default';
    composer_input_disabled: boolean;
    call_to_actions: Array<{
      type: 'postback';
      title: string;
      payload: string;
    }>;
  }>;
}

// -----------------------------------------------------------------------------
// User Profile
// -----------------------------------------------------------------------------

export interface MessengerUserProfile {
  first_name: string;
  last_name?: string;
  profile_pic?: string;
  locale?: string;
  timezone?: number;
  gender?: string;
}
