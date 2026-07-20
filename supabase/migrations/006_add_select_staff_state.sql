-- =============================================================================
-- Migration: Add SELECT_STAFF value to customer_state_status enum
-- Kept in its own migration/transaction: Postgres forbids using a newly-added
-- enum value in the same transaction that adds it.
-- =============================================================================

ALTER TYPE customer_state_status ADD VALUE IF NOT EXISTS 'SELECT_STAFF';
