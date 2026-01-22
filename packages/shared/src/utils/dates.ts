// =============================================================================
// Date utilities
// Polish locale formatting for Messenger bot
// =============================================================================

import { DEFAULT_TIMEZONE, POLISH_DAYS, POLISH_MONTHS } from './constants.js';

/**
 * Formats date for Polish display in Messenger
 * Example: "Pon 20.01 14:00"
 */
export function formatSlotForMessenger(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const dayName = POLISH_DAYS[d.getDay()];
  const day = d.getDate().toString().padStart(2, '0');
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const hours = d.getHours().toString().padStart(2, '0');
  const minutes = d.getMinutes().toString().padStart(2, '0');

  return `${dayName} ${day}.${month} ${hours}:${minutes}`;
}

/**
 * Formats date for full Polish display
 * Example: "20 stycznia 2024, godz. 14:00"
 */
export function formatFullPolishDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const day = d.getDate();
  const month = POLISH_MONTHS[d.getMonth()];
  const year = d.getFullYear();
  const hours = d.getHours().toString().padStart(2, '0');
  const minutes = d.getMinutes().toString().padStart(2, '0');

  return `${day} ${month} ${year}, godz. ${hours}:${minutes}`;
}

/**
 * Gets Warsaw timezone date
 */
export function getWarsawDate(date?: Date): Date {
  const d = date ?? new Date();
  return new Date(d.toLocaleString('en-US', { timeZone: DEFAULT_TIMEZONE }));
}

/**
 * Gets start of day in Warsaw timezone
 */
export function getStartOfDay(date?: Date): Date {
  const d = getWarsawDate(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Gets end of day in Warsaw timezone
 */
export function getEndOfDay(date?: Date): Date {
  const d = getWarsawDate(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Checks if date is today (Warsaw timezone)
 */
export function isToday(date: Date | string): boolean {
  const d = typeof date === 'string' ? new Date(date) : date;
  const today = getStartOfDay();
  const checkDate = getStartOfDay(d);
  return checkDate.getTime() === today.getTime();
}

/**
 * Adds minutes to a date
 */
export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

/**
 * Adds days to a date
 */
export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Parses time string (HH:MM) to minutes since midnight
 */
export function parseTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Converts minutes since midnight to time string (HH:MM)
 */
export function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

/**
 * Creates a date from date string and time string
 * @param dateStr YYYY-MM-DD
 * @param timeStr HH:MM
 */
export function createDateTime(dateStr: string, timeStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = timeStr.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

/**
 * Generates Google Calendar URL
 */
export function generateGoogleCalendarUrl(params: {
  title: string;
  description: string;
  location: string;
  startTime: Date;
  endTime: Date;
}): string {
  const formatGoogleDate = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', params.title);
  url.searchParams.set('details', params.description);
  url.searchParams.set('location', params.location);
  url.searchParams.set(
    'dates',
    `${formatGoogleDate(params.startTime)}/${formatGoogleDate(params.endTime)}`
  );

  return url.toString();
}

/**
 * Generates iCal (.ics) content
 */
export function generateICalContent(params: {
  title: string;
  description: string;
  location: string;
  startTime: Date;
  endTime: Date;
  uid: string;
}): string {
  const formatICalDate = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SlotBot//SlotBot//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${params.uid}@slotbot.app`,
    `DTSTAMP:${formatICalDate(new Date())}`,
    `DTSTART:${formatICalDate(params.startTime)}`,
    `DTEND:${formatICalDate(params.endTime)}`,
    `SUMMARY:${params.title}`,
    `DESCRIPTION:${params.description}`,
    `LOCATION:${params.location}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
