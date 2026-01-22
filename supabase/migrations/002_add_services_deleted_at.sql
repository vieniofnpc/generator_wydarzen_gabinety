-- =============================================================================
-- Migration: Add deleted_at column to services table
-- This enables permanent deletion (soft delete level 2)
-- =============================================================================

-- Add deleted_at column for permanent deletion tracking
ALTER TABLE services
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- Add index for faster queries filtering out permanently deleted services
CREATE INDEX IF NOT EXISTS idx_services_deleted_at ON services(deleted_at) WHERE deleted_at IS NULL;

-- Add comment explaining the deletion flow
COMMENT ON COLUMN services.deleted_at IS 'When set, service is permanently deleted and hidden from UI. Flow: active=true → active=false (soft delete) → deleted_at set (permanent delete)';
