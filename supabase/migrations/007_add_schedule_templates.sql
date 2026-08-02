-- =============================================================================
-- Migration: Cykliczne szablony grafiku (recurring schedule templates)
-- Adds schedule_templates (godziny pracy tygodniowo) i schedule_exceptions
-- (urlopy, dni wolne), plus backfill ustawien tenanta o sekcje "scheduling"
-- =============================================================================

-- =============================================================================
-- TABLES
-- =============================================================================

-- Table: schedule_templates (cykliczna regula tygodniowa - godziny pracy)
CREATE TABLE schedule_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=niedziela..6=sobota (JS Date.getDay())
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  interval_min SMALLINT, -- NULL = domyslnie duration_min uslugi (jak w createSlotsBulk)
  active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE INDEX idx_schedule_templates_tenant_id ON schedule_templates(tenant_id);
CREATE INDEX idx_schedule_templates_active ON schedule_templates(tenant_id, active);
CREATE INDEX idx_schedule_templates_lookup ON schedule_templates(service_id, staff_id, day_of_week);
CREATE INDEX idx_schedule_templates_deleted_at ON schedule_templates(deleted_at) WHERE deleted_at IS NULL;

-- Table: schedule_exceptions (wyjatki od szablonu - urlop, dzien wolny)
CREATE TABLE schedule_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES staff(id) ON DELETE CASCADE, -- NULL = dotyczy calego salonu (np. swieto)
  date_from DATE NOT NULL,
  date_to DATE NOT NULL,
  reason VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (date_to >= date_from)
);

CREATE INDEX idx_schedule_exceptions_tenant_id ON schedule_exceptions(tenant_id);
CREATE INDEX idx_schedule_exceptions_lookup ON schedule_exceptions(tenant_id, staff_id, date_from, date_to);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

ALTER TABLE schedule_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant schedule_templates"
  ON schedule_templates FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

ALTER TABLE schedule_exceptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant schedule_exceptions"
  ON schedule_exceptions FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- =============================================================================
-- BACKFILL: tenants.settings dostaje nowa sekcje "scheduling"
-- =============================================================================

UPDATE tenants
SET settings = jsonb_set(settings, '{scheduling}', '{"generationHorizonWeeks": 8}'::jsonb, true)
WHERE settings->'scheduling' IS NULL;

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE schedule_templates IS 'Cykliczne szablony grafiku - godziny pracy tygodniowo per usluga+pracownik, z ktorych auto-generowane sa sloty';
COMMENT ON TABLE schedule_exceptions IS 'Wyjatki od szablonu - urlop/dzien wolny; staff_id NULL = dotyczy calego salonu';
COMMENT ON COLUMN schedule_templates.day_of_week IS '0=niedziela, 1=poniedzialek, ..., 6=sobota (zgodnie z JS Date.getDay())';
COMMENT ON COLUMN schedule_templates.interval_min IS 'Odstep miedzy slotami w minutach; NULL = domyslnie czas trwania uslugi (jak w recznym bulk-create)';
COMMENT ON COLUMN schedule_exceptions.staff_id IS 'NULL = wyjatek dotyczy calego salonu (np. swieto); konkretna wartosc = urlop/dzien wolny jednej pracownicy';
