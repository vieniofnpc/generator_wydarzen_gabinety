-- =============================================================================
-- Migration: liczba tygodni generowania per szablon grafiku
-- NULL = uzyj domyslnej wartosci z ustawien salonu (scheduling.generationHorizonWeeks)
-- =============================================================================

ALTER TABLE schedule_templates
  ADD COLUMN horizon_weeks SMALLINT CHECK (horizon_weeks BETWEEN 1 AND 26);
