-- =============================================================================
-- Migration: Multi-staff support
-- Adds staff table, staff_services join table, staff_id on slots
-- =============================================================================

-- =============================================================================
-- TABLES
-- =============================================================================

-- Table: staff (pracownicy salonu)
CREATE TABLE staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_staff_tenant_id ON staff(tenant_id);
CREATE INDEX idx_staff_active ON staff(tenant_id, active);
CREATE INDEX idx_staff_deleted_at ON staff(deleted_at) WHERE deleted_at IS NULL;

-- Table: staff_services (przypisanie pracownikow do zabiegow, ktore moga wykonywac)
CREATE TABLE staff_services (
  staff_id UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (staff_id, service_id)
);

CREATE INDEX idx_staff_services_service_id ON staff_services(service_id);

-- Add staff_id to slots (nullable: NULL = slot sprzed tej funkcji / brak skonfigurowanych pracownikow)
ALTER TABLE slots ADD COLUMN staff_id UUID REFERENCES staff(id) ON DELETE SET NULL;

CREATE INDEX idx_slots_staff_id ON slots(staff_id);
CREATE INDEX idx_slots_service_staff_status ON slots(tenant_id, service_id, staff_id, status);

-- Add selected_staff_id to customer_state (wybrany przez klientke pracownik w trakcie rezerwacji)
ALTER TABLE customer_state ADD COLUMN selected_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

ALTER TABLE staff ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant staff"
  ON staff FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

ALTER TABLE staff_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant staff_services"
  ON staff_services FOR ALL
  USING (
    staff_id IN (
      SELECT id FROM staff WHERE tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid())
    )
  );

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE staff IS 'Pracownicy salonu (osoby wykonujace zabiegi)';
COMMENT ON TABLE staff_services IS 'Przypisanie pracownikow do zabiegow, ktore moga wykonywac';
COMMENT ON COLUMN slots.staff_id IS 'Pracownik przypisany do slotu; NULL = slot sprzed wdrozenia funkcji wielu pracownikow / salon bez skonfigurowanych pracownikow';
COMMENT ON COLUMN customer_state.selected_staff_id IS 'Wybrany przez klientke pracownik (NULL = brak preferencji / nie dotyczy)';
