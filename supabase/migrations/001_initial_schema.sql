-- =============================================================================
-- SlotBot Initial Database Schema
-- Based on PRD Section 5 - Model danych
-- =============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE slot_status AS ENUM ('FREE', 'LOCKED', 'CONFIRMED');
CREATE TYPE booking_status AS ENUM ('CONFIRMED', 'CANCELLED');
CREATE TYPE customer_state_status AS ENUM (
  'NEW',
  'WELCOME',
  'SELECT_SERVICE',
  'SELECT_SLOT',
  'CONFIRMATION',
  'BOOKED',
  'MANAGE_MENU',
  'CANCELLED'
);
CREATE TYPE activity_action AS ENUM (
  'BOOKING_CREATED',
  'BOOKING_CANCELLED',
  'BOOKING_CANCELLED_BY_SALON',
  'REMINDER_SENT',
  'CUSTOMER_CREATED',
  'SLOT_LOCKED',
  'SLOT_UNLOCKED'
);

-- =============================================================================
-- TABLES
-- =============================================================================

-- Table: tenants (salony)
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  fb_page_id VARCHAR(50),
  fb_access_token TEXT, -- Encrypted
  address VARCHAR(500),
  google_maps_link VARCHAR(500),
  timezone VARCHAR(50) NOT NULL DEFAULT 'Europe/Warsaw',
  settings JSONB NOT NULL DEFAULT '{
    "notifications": {
      "confirmation": true,
      "reminder24h": true,
      "reminder2h": false,
      "postVisit": false
    },
    "copy": {
      "welcomeMessage": "Hej {name}! 👋 Co chcesz zrobić?",
      "confirmationMessage": "Super! Twoja wizyta została potwierdzona ✨",
      "reminderMessage": "Przypominamy o wizycie jutro o {time} 💅",
      "cancellationMessage": "Twoja wizyta została odwołana. Zapraszamy ponownie! 🙏"
    },
    "display": {
      "showPrices": true,
      "maxActiveBookings": 3,
      "bookingHorizonDays": 30
    }
  }'::jsonb,
  is_test_mode BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for Facebook Page ID lookup
CREATE UNIQUE INDEX idx_tenants_fb_page_id ON tenants(fb_page_id) WHERE fb_page_id IS NOT NULL;

-- Table: users (właścicielki)
CREATE TABLE users (
  id UUID PRIMARY KEY, -- References Supabase Auth
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id) -- One user per tenant in MVP
);

-- Index for tenant lookup
CREATE INDEX idx_users_tenant_id ON users(tenant_id);

-- Table: customers (klientki)
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  psid VARCHAR(50) NOT NULL, -- Messenger PSID
  first_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, psid)
);

-- Indexes
CREATE INDEX idx_customers_tenant_id ON customers(tenant_id);
CREATE INDEX idx_customers_psid ON customers(psid);

-- Table: services (zabiegi)
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min > 0 AND duration_min <= 480),
  price DECIMAL(10, 2) CHECK (price >= 0),
  show_price BOOLEAN NOT NULL DEFAULT true,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index
CREATE INDEX idx_services_tenant_id ON services(tenant_id);
CREATE INDEX idx_services_active ON services(tenant_id, active);

-- Table: slots (terminy)
CREATE TABLE slots (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  status slot_status NOT NULL DEFAULT 'FREE',
  locked_by_psid VARCHAR(50),
  lock_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_time_range CHECK (end_time > start_time)
);

-- Indexes
CREATE INDEX idx_slots_tenant_id ON slots(tenant_id);
CREATE INDEX idx_slots_service_id ON slots(service_id);
CREATE INDEX idx_slots_start_time ON slots(start_time);
CREATE INDEX idx_slots_status ON slots(tenant_id, status);
CREATE INDEX idx_slots_lock_expires ON slots(lock_expires_at) WHERE status = 'LOCKED';

-- Table: bookings (rezerwacje)
CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
  status booking_status NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_bookings_tenant_id ON bookings(tenant_id);
CREATE INDEX idx_bookings_customer_id ON bookings(customer_id);
CREATE INDEX idx_bookings_slot_id ON bookings(slot_id);
CREATE INDEX idx_bookings_status ON bookings(tenant_id, status);
CREATE INDEX idx_bookings_created_at ON bookings(created_at);

-- Table: customer_state (stan konwersacji)
CREATE TABLE customer_state (
  psid VARCHAR(50) NOT NULL,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  state customer_state_status NOT NULL DEFAULT 'NEW',
  selected_service_id UUID REFERENCES services(id) ON DELETE SET NULL,
  selected_slot_id UUID REFERENCES slots(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, psid)
);

-- Index
CREATE INDEX idx_customer_state_updated ON customer_state(updated_at);

-- Table: activity_log (historia akcji)
CREATE TABLE activity_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  action activity_action NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_activity_log_tenant_id ON activity_log(tenant_id);
CREATE INDEX idx_activity_log_customer_id ON activity_log(customer_id);
CREATE INDEX idx_activity_log_action ON activity_log(action);
CREATE INDEX idx_activity_log_created_at ON activity_log(created_at);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

-- Enable RLS on all tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;

-- Users can only see their own tenant
CREATE POLICY "Users can view own tenant"
  ON tenants FOR SELECT
  USING (id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

CREATE POLICY "Users can update own tenant"
  ON tenants FOR UPDATE
  USING (id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Users table policy
CREATE POLICY "Users can view own record"
  ON users FOR SELECT
  USING (id = auth.uid());

-- Customers policy
CREATE POLICY "Users can view own tenant customers"
  ON customers FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Services policy
CREATE POLICY "Users can manage own tenant services"
  ON services FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Slots policy
CREATE POLICY "Users can manage own tenant slots"
  ON slots FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Bookings policy
CREATE POLICY "Users can manage own tenant bookings"
  ON bookings FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Customer state policy
CREATE POLICY "Users can view own tenant customer state"
  ON customer_state FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- Activity log policy
CREATE POLICY "Users can view own tenant activity"
  ON activity_log FOR SELECT
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));

-- =============================================================================
-- FUNCTIONS
-- =============================================================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for customer_state
CREATE TRIGGER update_customer_state_updated_at
  BEFORE UPDATE ON customer_state
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- Function to clean up expired locks (called by CRON)
CREATE OR REPLACE FUNCTION cleanup_expired_locks()
RETURNS INTEGER AS $$
DECLARE
  cleaned_count INTEGER;
BEGIN
  UPDATE slots
  SET
    status = 'FREE',
    locked_by_psid = NULL,
    lock_expires_at = NULL
  WHERE
    status = 'LOCKED'
    AND lock_expires_at < NOW();

  GET DIAGNOSTICS cleaned_count = ROW_COUNT;
  RETURN cleaned_count;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE tenants IS 'Salony korzystające z SlotBot';
COMMENT ON TABLE users IS 'Właścicielki salonów (linked to Supabase Auth)';
COMMENT ON TABLE customers IS 'Klientki rezerwujące przez Messenger';
COMMENT ON TABLE services IS 'Zabiegi oferowane przez salon';
COMMENT ON TABLE slots IS 'Dostępne terminy dla zabiegów';
COMMENT ON TABLE bookings IS 'Rezerwacje klientek';
COMMENT ON TABLE customer_state IS 'Stan konwersacji bota dla klientki';
COMMENT ON TABLE activity_log IS 'Historia akcji w systemie';

COMMENT ON COLUMN slots.locked_by_psid IS 'PSID klientki która zalokowała slot';
COMMENT ON COLUMN slots.lock_expires_at IS 'Czas wygaśnięcia locka (10 minut)';
