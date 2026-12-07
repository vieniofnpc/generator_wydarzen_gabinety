-- =============================================================================
-- Migration: backfill - odbyte rezerwacje (termin zakończony) dostają status COMPLETED
-- Od teraz robi to cron (markCompletedBookings); tu nadrabiamy historię.
-- =============================================================================

UPDATE bookings b
SET status = 'COMPLETED'
FROM slots s
WHERE s.id = b.slot_id
  AND b.status = 'CONFIRMED'
  AND s.end_time < NOW();
