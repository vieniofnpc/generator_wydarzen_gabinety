// =============================================================================
// Constants
// Based on PRD specifications
// =============================================================================

// Lock timeout in minutes (PRD Section 6)
export const SLOT_LOCK_TIMEOUT_MIN = 10;

// Maximum active (future, confirmed) bookings per customer
export const MAX_ACTIVE_BOOKINGS = 5;

// Booking horizon in days (PRD Section 20)
export const BOOKING_HORIZON_DAYS = 30;

// CRON interval in minutes (PRD Section 12)
export const CRON_INTERVAL_MIN = 5;

// Reminder times
export const REMINDER_24H_MIN = 24 * 60; // 1440 minutes
export const REMINDER_2H_MIN = 2 * 60; // 120 minutes

// Timezone (hardcoded for Poland, PRD Section 3)
export const DEFAULT_TIMEZONE = 'Europe/Warsaw';

// Facebook API
export const FB_GRAPH_API_VERSION = 'v18.0';
export const FB_GRAPH_API_URL = `https://graph.facebook.com/${FB_GRAPH_API_VERSION}`;

// Message Tags (PRD Section 7.6)
// Messenger standard messaging window (we may only message first within 24h of the user's last message)
export const MESSENGER_WINDOW_HOURS = 24;
// Warn waitlisted customers this long after their last message that the window is closing
export const WAITLIST_WARNING_AFTER_HOURS = 23;

// Quick Reply limits
export const MAX_QUICK_REPLIES = 13;
export const MAX_QUICK_REPLY_TITLE_LENGTH = 20;

// Data retention (PRD Section 11.3)
export const DATA_RETENTION_MONTHS = 12;

// Default rolling horizon (in weeks) for auto-generating slots from schedule templates
export const SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS = 8;

// Default tenant settings
export const DEFAULT_TENANT_SETTINGS = {
  notifications: {
    confirmation: true,
    reminder24h: true,
    reminder2h: false,
    postVisit: false,
  },
  copy: {
    welcomeMessage: 'Hej {name}! 👋 Co chcesz zrobić?',
    confirmationMessage: 'Super! Twoja wizyta została potwierdzona ✨',
    reminderMessage: 'Przypominamy o wizycie jutro o {time} 💅',
    cancellationMessage: 'Twoja wizyta została odwołana. Zapraszamy ponownie! 🙏',
  },
  display: {
    showPrices: true,
    maxActiveBookings: MAX_ACTIVE_BOOKINGS,
    bookingHorizonDays: BOOKING_HORIZON_DAYS,
  },
  scheduling: {
    generationHorizonWeeks: SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS,
  },
} as const;

// State machine valid transitions (PRD Section 6)
export const VALID_STATE_TRANSITIONS: Record<string, string[]> = {
  // BOOK_START can arrive from any resting state (persistent menu, "Kolejny zabieg"), so those
  // states must allow SELECT_SERVICE. A rejected transition is silently ignored and would
  // leave selected_service_id unsaved, which sends the customer into the fallback loop.
  NEW: ['WELCOME', 'SELECT_SERVICE'],
  WELCOME: ['SELECT_SERVICE', 'MANAGE_MENU'],
  SELECT_SERVICE: ['SELECT_STAFF', 'SELECT_SLOT', 'WELCOME'], // SELECT_SLOT direct path used when ≤1 qualified staff (silent skip)
  SELECT_STAFF: ['SELECT_SLOT', 'SELECT_SERVICE', 'WELCOME'],
  SELECT_SLOT: ['CONFIRMATION', 'SELECT_SERVICE', 'SELECT_STAFF', 'WELCOME'],
  CONFIRMATION: ['BOOKED', 'SELECT_SLOT', 'WELCOME'],
  BOOKED: ['MANAGE_MENU', 'SELECT_SERVICE', 'WELCOME'],
  MANAGE_MENU: ['CANCELLED', 'SELECT_SERVICE', 'WELCOME'],
  CANCELLED: ['SELECT_SERVICE', 'WELCOME'],
};

// Booking status transitions. COMPLETED is set by the cron after the slot ends;
// NO_SHOW is marked by the salon and can be reverted to COMPLETED (mistaken click).
// Finished bookings (COMPLETED / NO_SHOW) cannot be cancelled: the slot is in the past.
export const VALID_BOOKING_STATUS_TRANSITIONS: Record<string, string[]> = {
  CONFIRMED: ['COMPLETED', 'NO_SHOW', 'CANCELLED'],
  COMPLETED: ['NO_SHOW'],
  NO_SHOW: ['COMPLETED'],
  CANCELLED: [],
};

// Polish day names
export const POLISH_DAYS = [
  'Niedz',
  'Pon',
  'Wt',
  'Śr',
  'Czw',
  'Pt',
  'Sob',
] as const;

// Polish month names
export const POLISH_MONTHS = [
  'stycznia',
  'lutego',
  'marca',
  'kwietnia',
  'maja',
  'czerwca',
  'lipca',
  'sierpnia',
  'września',
  'października',
  'listopada',
  'grudnia',
] as const;
