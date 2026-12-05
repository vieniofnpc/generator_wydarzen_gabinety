-- =============================================================================
-- Migration: data koncowa szablonu grafiku
-- NULL = szablon bez daty konca (generuje terminy w ruchomym horyzoncie)
-- =============================================================================

ALTER TABLE schedule_templates ADD COLUMN end_date DATE;
