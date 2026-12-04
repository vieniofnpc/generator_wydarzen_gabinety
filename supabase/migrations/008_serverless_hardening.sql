-- =============================================================================
-- 008: Serverless hardening
--  - RLS on post_templates (global read-only templates)
--  - fixed search_path on helper functions
--  - webhook idempotency table (replaces in-memory Set)
--  - slot pagination offset stored in customer_state (replaces in-memory Map)
-- =============================================================================

-- 1. RLS on post_templates: authenticated users may read, writes only via service role
ALTER TABLE public.post_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read post templates" ON public.post_templates;
CREATE POLICY "Authenticated can read post templates"
  ON public.post_templates FOR SELECT
  TO authenticated
  USING (true);

-- 2. Immutable search_path for helper functions
ALTER FUNCTION public.update_updated_at() SET search_path = public;
ALTER FUNCTION public.cleanup_expired_locks() SET search_path = public;

-- 3. Webhook idempotency (shared across serverless instances)
CREATE TABLE IF NOT EXISTS public.processed_webhook_events (
  event_id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_processed_webhook_events_created
  ON public.processed_webhook_events(created_at);
ALTER TABLE public.processed_webhook_events ENABLE ROW LEVEL SECURITY;
-- no policies: accessible only with service role
COMMENT ON TABLE public.processed_webhook_events IS 'Facebook webhook event ids already handled (idempotency); cleaned by cron';

-- 4. Slot pagination offset
ALTER TABLE public.customer_state
  ADD COLUMN IF NOT EXISTS slot_offset INTEGER NOT NULL DEFAULT 0;
