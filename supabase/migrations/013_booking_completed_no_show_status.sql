-- =============================================================================
-- Migration: statusy rezerwacji COMPLETED (odbyta) i NO_SHOW (nie stawiła się)
-- oraz akcje dziennika aktywności dla ręcznego oznaczania nieobecności.
-- Kept in its own migration/transaction: Postgres forbids using a newly-added
-- enum value in the same transaction that adds it (backfill is in 014).
-- =============================================================================

ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'COMPLETED';
ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'NO_SHOW';

ALTER TYPE activity_action ADD VALUE IF NOT EXISTS 'BOOKING_NO_SHOW';
ALTER TYPE activity_action ADD VALUE IF NOT EXISTS 'BOOKING_NO_SHOW_REVERTED';
