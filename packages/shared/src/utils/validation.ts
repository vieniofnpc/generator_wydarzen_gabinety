// =============================================================================
// Validation utilities
// =============================================================================

import { VALID_STATE_TRANSITIONS, VALID_BOOKING_STATUS_TRANSITIONS } from './constants.js';
import type { CustomerState, BookingStatus } from '../types/database.js';

/**
 * Validates if a booking status change is allowed
 */
export function isValidBookingStatusTransition(from: BookingStatus, to: BookingStatus): boolean {
  return VALID_BOOKING_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Validates if a state transition is allowed
 */
export function isValidStateTransition(
  from: CustomerState,
  to: CustomerState
): boolean {
  const validNextStates = VALID_STATE_TRANSITIONS[from];
  return validNextStates?.includes(to) ?? false;
}

/**
 * Validates email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validates Polish phone number
 */
export function isValidPolishPhone(phone: string): boolean {
  // Accepts formats: +48123456789, 48123456789, 123456789, 123-456-789
  const cleaned = phone.replace(/[\s-]/g, '');
  const phoneRegex = /^(\+?48)?[0-9]{9}$/;
  return phoneRegex.test(cleaned);
}

/**
 * Validates time format HH:MM
 */
export function isValidTimeFormat(time: string): boolean {
  const timeRegex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
  return timeRegex.test(time);
}

/**
 * Validates date format YYYY-MM-DD
 */
export function isValidDateFormat(date: string): boolean {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(date)) return false;

  const parsed = new Date(date);
  return !isNaN(parsed.getTime());
}

/**
 * Validates UUID format
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Validates service duration (must be positive and reasonable)
 */
export function isValidDuration(minutes: number): boolean {
  return minutes > 0 && minutes <= 480; // Max 8 hours
}

/**
 * Validates price (must be non-negative)
 */
export function isValidPrice(price: number): boolean {
  return price >= 0 && price <= 100000; // Max 100,000 PLN
}

/**
 * Sanitizes text input (removes dangerous characters)
 */
export function sanitizeText(text: string): string {
  return text
    .trim()
    .replace(/[<>]/g, '') // Remove HTML brackets
    .slice(0, 1000); // Limit length
}

/**
 * Validates Facebook Page ID format
 */
export function isValidFacebookPageId(pageId: string): boolean {
  // Facebook Page IDs are numeric strings
  return /^\d+$/.test(pageId);
}

/**
 * Validates Messenger PSID format
 */
export function isValidPSID(psid: string): boolean {
  // PSIDs are numeric strings
  return /^\d+$/.test(psid);
}
