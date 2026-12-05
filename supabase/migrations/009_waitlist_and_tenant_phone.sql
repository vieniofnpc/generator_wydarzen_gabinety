-- =============================================================================
-- Migration: Waitlist ("powiadom mnie o wolnych terminach") + salon phone
--  - tenants.phone: telefon kontaktowy salonu (pokazywany klientkom przez bota)
--  - customers.last_message_at: ostatnia wiadomosc klientki (okno 24h Messengera)
--  - waitlist_entries: zapisy klientek na powiadomienie o wolnym terminie
-- =============================================================================

ALTER TABLE tenants ADD COLUMN phone VARCHAR(30);

ALTER TABLE customers ADD COLUMN last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE waitlist_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  psid VARCHAR(100) NOT NULL,
  -- NULL = dowolny zabieg (np. salon nie mial zadnych aktywnych zabiegow)
  service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  -- NULL = bez preferencji pracownika
  staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'WAITING'
    CHECK (status IN ('WAITING', 'NOTIFIED', 'EXPIRED', 'CANCELLED', 'CONTACTED')),
  window_warning_sent_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_waitlist_tenant_status ON waitlist_entries(tenant_id, status);
CREATE INDEX idx_waitlist_waiting ON waitlist_entries(status) WHERE status = 'WAITING';

-- Jedna aktywna (WAITING) pozycja na klientke + zabieg + pracownika
CREATE UNIQUE INDEX idx_waitlist_unique_waiting ON waitlist_entries (
  tenant_id,
  customer_id,
  COALESCE(service_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(staff_id, '00000000-0000-0000-0000-000000000000'::uuid)
) WHERE status = 'WAITING';

ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own tenant waitlist"
  ON waitlist_entries FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

COMMENT ON COLUMN tenants.phone IS 'Telefon kontaktowy salonu, podawany klientkom przez bota gdy brak wolnych terminow';
COMMENT ON COLUMN customers.last_message_at IS 'Ostatnia wiadomosc klientki do strony; Messenger pozwala pisac pierwszy tylko do 24h od niej';
COMMENT ON TABLE waitlist_entries IS 'Zapisy klientek na powiadomienie o wolnym terminie (obowiazuje okno 24h od ostatniej wiadomosci klientki)';
