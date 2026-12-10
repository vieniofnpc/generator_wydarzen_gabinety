-- =============================================================================
-- Migration: "Zmień termin" - przeniesienie wizyty bez anulowania
--  * activity_action: BOOKING_RESCHEDULED
--  * customer_state.reschedule_booking_id: wizyta, którą klientka właśnie przenosi
--    (gdy ustawione, wybór terminu w bocie przenosi tę rezerwację zamiast tworzyć nową)
-- ADD VALUE is not used in this migration, so one transaction is fine.
-- =============================================================================

ALTER TYPE activity_action ADD VALUE IF NOT EXISTS 'BOOKING_RESCHEDULED';

ALTER TABLE customer_state
  ADD COLUMN IF NOT EXISTS reschedule_booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;

COMMENT ON COLUMN customer_state.reschedule_booking_id IS 'Rezerwacja przenoszona przez klientkę (NULL = zwykła rezerwacja)';
