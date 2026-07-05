-- =============================================================================
-- Migration: Track acceptance of Regulamin and Polityka Prywatności
-- =============================================================================

ALTER TABLE users
  ADD COLUMN terms_accepted_at TIMESTAMPTZ;

COMMENT ON COLUMN users.terms_accepted_at IS 'Data i godzina akceptacji Regulaminu oraz Polityki Prywatności przy rejestracji konta';
