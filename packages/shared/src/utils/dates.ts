// =============================================================================
// Date utilities
// Polish locale formatting for Messenger bot
// =============================================================================

import { DEFAULT_TIMEZONE, POLISH_DAYS, POLISH_MONTHS } from './constants.js';

// -----------------------------------------------------------------------------
// Timezone helpers
// The server (Vercel) runs in UTC, so anything that turns an instant into a
// wall-clock time (or back) must name the timezone explicitly instead of
// relying on Date's local getters/constructors.
// -----------------------------------------------------------------------------

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0=Sunday .. 6=Saturday
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Wall-clock components of an instant in the given timezone
 */
export function getZonedDateParts(
  date: Date | string,
  timeZone: string = DEFAULT_TIMEZONE
): ZonedDateParts {
  const d = typeof date === 'string' ? new Date(date) : date;
  const values: Record<string, number> = {};
  for (const part of getPartsFormatter(timeZone).formatToParts(d)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
    weekday: new Date(Date.UTC(values.year, values.month - 1, values.day)).getUTCDay(),
  };
}

/**
 * Offset of a timezone from UTC at a given instant, in ms (Warsaw: +1h or +2h)
 */
function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = getZonedDateParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Formats date for Polish display in Messenger (Warsaw time)
 * Example: "Pon 20.01 14:00"
 */
export function formatSlotForMessenger(date: Date | string): string {
  const p = getZonedDateParts(date);
  const dayName = POLISH_DAYS[p.weekday];
  const day = p.day.toString().padStart(2, '0');
  const month = p.month.toString().padStart(2, '0');
  const hours = p.hour.toString().padStart(2, '0');
  const minutes = p.minute.toString().padStart(2, '0');

  return `${dayName} ${day}.${month} ${hours}:${minutes}`;
}

/**
 * Formats date for full Polish display (Warsaw time)
 * Example: "20 stycznia 2024, godz. 14:00"
 */
export function formatFullPolishDate(date: Date | string): string {
  const p = getZonedDateParts(date);
  const month = POLISH_MONTHS[p.month - 1];
  const hours = p.hour.toString().padStart(2, '0');
  const minutes = p.minute.toString().padStart(2, '0');

  return `${p.day} ${month} ${p.year}, godz. ${hours}:${minutes}`;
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
 * Creates the instant for a wall-clock date and time in a timezone
 * (default Europe/Warsaw), independent of the server's own timezone.
 * @param dateStr YYYY-MM-DD
 * @param timeStr HH:MM
 */
export function createDateTime(
  dateStr: string,
  timeStr: string,
  timeZone: string = DEFAULT_TIMEZONE
): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = timeStr.split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, hours, minutes, 0, 0);

  // Subtract the zone's offset; re-check once so DST switch days resolve correctly
  const firstOffset = getTimeZoneOffsetMs(new Date(guess), timeZone);
  let result = guess - firstOffset;
  const secondOffset = getTimeZoneOffsetMs(new Date(result), timeZone);
  if (secondOffset !== firstOffset) {
    result = guess - secondOffset;
  }
  return new Date(result);
}

/**
 * Adds days to a YYYY-MM-DD calendar date (no timezone involved)
 */
export function addDaysToDateString(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return d.toISOString().slice(0, 10);
}

/**
 * Calendar date (YYYY-MM-DD) of an instant in the given timezone
 */
export function getZonedDateString(
  date: Date | string = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): string {
  const p = getZonedDateParts(date, timeZone);
  return `${p.year}-${p.month.toString().padStart(2, '0')}-${p.day.toString().padStart(2, '0')}`;
}

/**
 * The instant at which the (Warsaw) calendar day of `date` starts
 */
export function getWarsawDayStart(date: Date | string = new Date()): Date {
  return createDateTime(getZonedDateString(date), '00:00');
}

/**
 * The instant at which the (Warsaw) calendar day after `date` starts
 */
export function getWarsawNextDayStart(date: Date | string = new Date()): Date {
  return createDateTime(addDaysToDateString(getZonedDateString(date), 1), '00:00');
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
