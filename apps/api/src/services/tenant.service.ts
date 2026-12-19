// =============================================================================
// Tenant Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { DEFAULT_TENANT_SETTINGS } from '@slotbot/shared';
import type { Tenant, UpdateTenantInput, TenantSettings } from '@slotbot/shared';

/**
 * Gets tenant by ID
 */
export async function getTenant(tenantId: string): Promise<Tenant | null> {
  const { data, error } = await supabaseAdmin
    .from('tenants')
    .select('*')
    .eq('id', tenantId)
    .single();

  if (error || !data) return null;

  // Decrypt FB access token if present
  if (data.fb_access_token) {
    try {
      data.fb_access_token = decrypt(data.fb_access_token);
    } catch {
      // Token might be corrupted, treat as null
      data.fb_access_token = null;
    }
  }

  return data as Tenant;
}

/**
 * Gets tenant by Facebook Page ID
 */
export async function getTenantByPageId(pageId: string): Promise<Tenant | null> {
  const { data, error } = await supabaseAdmin
    .from('tenants')
    .select('*')
    .eq('fb_page_id', pageId)
    .single();

  if (error || !data) return null;

  if (data.fb_access_token) {
    try {
      data.fb_access_token = decrypt(data.fb_access_token);
    } catch {
      data.fb_access_token = null;
    }
  }

  return data as Tenant;
}

/**
 * Creates a new tenant
 */
export async function createTenant(
  name: string,
  userId: string,
  email: string,
  termsAcceptedAt: string
): Promise<Tenant> {
  const settings: TenantSettings = DEFAULT_TENANT_SETTINGS;

  const { data: tenant, error: tenantError } = await supabaseAdmin
    .from('tenants')
    .insert({
      name,
      timezone: 'Europe/Warsaw',
      settings,
      is_test_mode: false,
    })
    .select()
    .single();

  if (tenantError || !tenant) {
    throw new Error(`Failed to create tenant: ${tenantError?.message}`);
  }

  // Link user to tenant
  const { error: userError } = await supabaseAdmin
    .from('users')
    .insert({
      id: userId,
      tenant_id: tenant.id,
      email,
      terms_accepted_at: termsAcceptedAt,
    });

  if (userError) {
    // Rollback tenant creation
    await supabaseAdmin.from('tenants').delete().eq('id', tenant.id);
    throw new Error(`Failed to link user to tenant: ${userError.message}`);
  }

  return tenant as Tenant;
}

/**
 * Updates tenant settings
 */
export async function updateTenant(
  tenantId: string,
  updates: UpdateTenantInput
): Promise<Tenant> {
  const { data, error } = await supabaseAdmin
    .from('tenants')
    .update(updates)
    .eq('id', tenantId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to update tenant: ${error?.message}`);
  }

  return data as Tenant;
}

/**
 * Connects Facebook Page to tenant
 */
export async function connectFacebookPage(
  tenantId: string,
  pageId: string,
  accessToken: string
): Promise<void> {
  const encryptedToken = encrypt(accessToken);

  const { error } = await supabaseAdmin
    .from('tenants')
    .update({
      fb_page_id: pageId,
      fb_access_token: encryptedToken,
    })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to connect Facebook page: ${error.message}`);
  }
}

/**
 * Disconnects Facebook Page from tenant
 */
export async function disconnectFacebookPage(tenantId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('tenants')
    .update({
      fb_page_id: null,
      fb_access_token: null,
    })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to disconnect Facebook page: ${error.message}`);
  }
}

/**
 * Updates tenant notification settings
 */
export async function updateNotificationSettings(
  tenantId: string,
  notifications: Partial<TenantSettings['notifications']>
): Promise<void> {
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new Error('Tenant not found');

  const updatedSettings: TenantSettings = {
    ...tenant.settings,
    notifications: {
      ...tenant.settings.notifications,
      ...notifications,
    },
  };

  const { error } = await supabaseAdmin
    .from('tenants')
    .update({ settings: updatedSettings })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to update notification settings: ${error.message}`);
  }
}

/**
 * Updates tenant scheduling settings (e.g. rolling horizon for auto-generated
 * slots from recurring schedule templates)
 */
export async function updateSchedulingSettings(
  tenantId: string,
  scheduling: Partial<TenantSettings['scheduling']>
): Promise<void> {
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new Error('Tenant not found');

  const updatedSettings: TenantSettings = {
    ...tenant.settings,
    scheduling: {
      ...tenant.settings.scheduling,
      ...scheduling,
    },
  };

  const { error } = await supabaseAdmin
    .from('tenants')
    .update({ settings: updatedSettings })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to update scheduling settings: ${error.message}`);
  }
}

/**
 * Updates tenant online payment settings (salon IBAN + on/off switch).
 * Input is already validated by the route (valid IBAN when enabled).
 */
export async function updatePaymentSettings(
  tenantId: string,
  payments: NonNullable<TenantSettings['payments']>
): Promise<void> {
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new Error('Tenant not found');

  const updatedSettings: TenantSettings = {
    ...tenant.settings,
    payments,
  };

  const { error } = await supabaseAdmin
    .from('tenants')
    .update({ settings: updatedSettings })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to update payment settings: ${error.message}`);
  }
}

/**
 * Marks the onboarding wizard as completed or skipped (stored in tenants.settings,
 * so no migration is needed). Existing onboarding data is kept, the other timestamp
 * is cleared so the latest decision wins.
 */
export async function updateOnboardingStatus(
  tenantId: string,
  status: 'completed' | 'skipped'
): Promise<void> {
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new Error('Tenant not found');

  const now = new Date().toISOString();
  const updatedSettings: TenantSettings = {
    ...tenant.settings,
    onboarding: status === 'completed' ? { completedAt: now } : { skippedAt: now },
  };

  const { error } = await supabaseAdmin
    .from('tenants')
    .update({ settings: updatedSettings })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Failed to update onboarding status: ${error.message}`);
  }
}
