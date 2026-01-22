// =============================================================================
// Activity Log Service
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type { ActivityLog, ActivityAction } from '@slotbot/shared';

/**
 * Logs an activity
 */
export async function logActivity(
  tenantId: string,
  customerId: string | null,
  action: ActivityAction,
  details: Record<string, unknown> = {}
): Promise<ActivityLog> {
  const { data, error } = await supabaseAdmin
    .from('activity_log')
    .insert({
      tenant_id: tenantId,
      customer_id: customerId,
      action,
      details,
    })
    .select()
    .single();

  if (error) {
    console.error('Failed to log activity:', error);
    // Don't throw - activity logging should not break main flow
    return {
      id: '',
      tenant_id: tenantId,
      customer_id: customerId,
      action,
      details,
      created_at: new Date().toISOString(),
    };
  }

  return data as ActivityLog;
}

/**
 * Gets activity logs for a tenant
 */
export async function getActivityLogs(
  tenantId: string,
  options: {
    customerId?: string;
    action?: ActivityAction;
    limit?: number;
    offset?: number;
  } = {}
): Promise<ActivityLog[]> {
  let query = supabaseAdmin
    .from('activity_log')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (options.customerId) {
    query = query.eq('customer_id', options.customerId);
  }

  if (options.action) {
    query = query.eq('action', options.action);
  }

  if (options.limit) {
    const offset = options.offset ?? 0;
    query = query.range(offset, offset + options.limit - 1);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get activity logs: ${error.message}`);
  }

  return data as ActivityLog[];
}

/**
 * Cleans up old activity logs (older than retention period)
 */
export async function cleanupOldLogs(retentionMonths = 12): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setMonth(cutoffDate.getMonth() - retentionMonths);

  const { data, error } = await supabaseAdmin
    .from('activity_log')
    .delete()
    .lt('created_at', cutoffDate.toISOString())
    .select();

  if (error) {
    console.error('Failed to cleanup old logs:', error);
    return 0;
  }

  return data?.length ?? 0;
}
