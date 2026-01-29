-- =============================================================================
-- Migration: Post Templates and Generated Posts
-- Enables Facebook post generation from slot groups
-- =============================================================================

-- Enum for post styles
CREATE TYPE post_style AS ENUM ('neutral', 'sales', 'short');

-- Enum for post status
CREATE TYPE post_status AS ENUM ('draft', 'copied');

-- Enum for post channel
CREATE TYPE post_channel AS ENUM ('facebook');

-- -----------------------------------------------------------------------------
-- Table: post_templates
-- Stores reusable post templates with structure and rules
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS post_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) UNIQUE NOT NULL, -- e.g., FB_NEUTRAL_V1
  channel post_channel NOT NULL DEFAULT 'facebook',
  style post_style NOT NULL,
  name VARCHAR(100) NOT NULL, -- Display name
  language VARCHAR(10) NOT NULL DEFAULT 'pl',
  version INTEGER NOT NULL DEFAULT 1,
  structure_json JSONB NOT NULL, -- Template structure with placeholders
  rules_json JSONB NOT NULL, -- Rendering rules
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for active templates lookup
CREATE INDEX idx_post_templates_active ON post_templates(is_active, channel, style);

-- -----------------------------------------------------------------------------
-- Table: generated_posts
-- Stores generated posts for tracking and history
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS generated_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES post_templates(id),
  service_id UUID NOT NULL REFERENCES services(id),
  date DATE NOT NULL, -- Date for which post was generated
  content TEXT NOT NULL, -- Generated post content
  status post_status NOT NULL DEFAULT 'draft',
  slot_ids UUID[] NOT NULL, -- Array of slot IDs included
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  copied_at TIMESTAMPTZ
);

-- Indexes for generated posts
CREATE INDEX idx_generated_posts_tenant ON generated_posts(tenant_id);
CREATE INDEX idx_generated_posts_service_date ON generated_posts(service_id, date);
CREATE INDEX idx_generated_posts_status ON generated_posts(status);

-- RLS for generated_posts
ALTER TABLE generated_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own tenant posts" ON generated_posts
  FOR SELECT USING (
    tenant_id IN (
      SELECT tenant_id FROM users WHERE id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own tenant posts" ON generated_posts
  FOR INSERT WITH CHECK (
    tenant_id IN (
      SELECT tenant_id FROM users WHERE id = auth.uid()
    )
  );

CREATE POLICY "Users can update own tenant posts" ON generated_posts
  FOR UPDATE USING (
    tenant_id IN (
      SELECT tenant_id FROM users WHERE id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- Seed: Default Post Templates (3 styles)
-- -----------------------------------------------------------------------------

-- 1. Neutralny / Informacyjny
INSERT INTO post_templates (code, channel, style, name, language, version, structure_json, rules_json)
VALUES (
  'FB_NEUTRAL_V1',
  'facebook',
  'neutral',
  'Neutralny / Informacyjny',
  'pl',
  1,
  '{
    "header": "📅 Nowe dostępne terminy – {{service_name}}",
    "date_line": "📍 {{date_label}}",
    "slots_block": {
      "type": "list",
      "prefix": "⏰ Dostępne godziny:",
      "item": "• {{slot}}",
      "max_items": 3,
      "overflow": "+ inne dostępne terminy"
    },
    "cta": "📩 Rezerwacja przez wiadomość prywatną\nlub link w profilu."
  }'::jsonb,
  '{
    "max_slots": 3,
    "group_by": "day",
    "date_format": "long_pl",
    "sort": "asc"
  }'::jsonb
);

-- 2. Sprzedażowy / Emocjonalny
INSERT INTO post_templates (code, channel, style, name, language, version, structure_json, rules_json)
VALUES (
  'FB_SALES_V1',
  'facebook',
  'sales',
  'Sprzedażowy / Emocjonalny',
  'pl',
  1,
  '{
    "header": "✨ Wolne terminy na {{service_name}} ✨",
    "date_line": "👰 {{date_label}}",
    "slots_block": {
      "type": "list",
      "prefix": "",
      "item": "⏰ {{slot}}",
      "max_items": 3,
      "overflow": "+ inne dostępne terminy"
    },
    "emotion_line": "Jeśli szukasz idealnego zabiegu\nna ten wyjątkowy dzień — zapraszam 🤍",
    "cta": "📩 Napisz do nas, aby zarezerwować termin"
  }'::jsonb,
  '{
    "max_slots": 3,
    "group_by": "day",
    "date_format": "short_pl",
    "sort": "asc"
  }'::jsonb
);

-- 3. Krótki / Szybki (mobile-first)
INSERT INTO post_templates (code, channel, style, name, language, version, structure_json, rules_json)
VALUES (
  'FB_SHORT_V1',
  'facebook',
  'short',
  'Krótki / Szybki',
  'pl',
  1,
  '{
    "header": "💄 {{service_name}} – wolne terminy!",
    "date_line": "📅 {{date_short}}",
    "slots_block": {
      "type": "inline",
      "prefix": "⏰ ",
      "item": "{{slot}}",
      "separator": " | ",
      "max_items": 3,
      "overflow": "+ więcej"
    },
    "cta": "📩 Rezerwacja: wiadomość prywatna"
  }'::jsonb,
  '{
    "max_slots": 3,
    "group_by": "day",
    "date_format": "short_pl",
    "sort": "asc"
  }'::jsonb
);

-- Add comment
COMMENT ON TABLE post_templates IS 'Reusable templates for generating Facebook posts from slot groups';
COMMENT ON TABLE generated_posts IS 'History of generated posts with status tracking';
