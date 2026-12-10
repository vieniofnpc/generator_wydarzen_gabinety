-- =============================================================================
-- Migration: informacje dla klientki przed zabiegiem (services.prep_notes)
-- Opcjonalna checklista przygotowania (np. bez makijażu, bez opalania), wysyłana
-- w potwierdzeniu rezerwacji i w przypomnieniu 24 h przed wizytą.
-- =============================================================================

ALTER TABLE services
  ADD COLUMN IF NOT EXISTS prep_notes TEXT CHECK (prep_notes IS NULL OR char_length(prep_notes) <= 1000);

COMMENT ON COLUMN services.prep_notes IS 'Informacje dla klientki przed zabiegiem (NULL = brak); wysyłane w potwierdzeniu i przypomnieniu 24h';
