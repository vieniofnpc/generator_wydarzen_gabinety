-- =============================================================================
-- Migration: przerwa po zabiegu (buffer_min)
-- Minuty, ktore pracownica potrzebuje po zabiegu, zanim moze przyjac kolejna wizyte.
-- =============================================================================

ALTER TABLE services
  ADD COLUMN buffer_min SMALLINT NOT NULL DEFAULT 0 CHECK (buffer_min BETWEEN 0 AND 240);
