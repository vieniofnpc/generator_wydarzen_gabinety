-- =============================================================================
-- Migration: lekki profil klientki (notatki i tagi widoczne tylko dla salonu)
-- Liczniki wizyt i no-show wynikają z bookings.status (COMPLETED / NO_SHOW /
-- CANCELLED, migracja 013), więc nie dodajemy nowych kolumn w bookings.
-- Bez nowych wartości enuma.
-- =============================================================================

-- Table: customer_notes (wpisy z datą)
CREATE TABLE customer_notes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customer_notes_customer ON customer_notes(tenant_id, customer_id, created_at DESC);

-- Table: customer_tags (własne etykiety salonu)
CREATE TABLE customer_tags (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name VARCHAR(30) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- "VIP" i "vip" to ten sam tag u jednej klientki
CREATE UNIQUE INDEX idx_customer_tags_unique_name ON customer_tags(customer_id, lower(name));
CREATE INDEX idx_customer_tags_tenant_name ON customer_tags(tenant_id, lower(name));

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

ALTER TABLE customer_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant customer_notes"
  ON customer_notes FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

ALTER TABLE customer_tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant customer_tags"
  ON customer_tags FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));
