// =============================================================================
// Schedule Template Service
// Cykliczne szablony grafiku (godziny pracy tygodniowo) + wyjatki (urlopy)
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import {
  addDays,
  addDaysToDateString,
  getStartOfDay,
  createDateTime,
  SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS,
} from '@slotbot/shared';
import type {
  ScheduleTemplate,
  CreateScheduleTemplateInput,
  UpdateScheduleTemplateInput,
  ScheduleException,
  CreateScheduleExceptionInput,
  Tenant,
} from '@slotbot/shared';
import { getService } from './service.service.js';
import { assertStaffQualified, createSlotsBulk } from './slot.service.js';
import { getTenant } from './tenant.service.js';

function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// -----------------------------------------------------------------------------
// schedule_templates CRUD
// -----------------------------------------------------------------------------

/**
 * Gets schedule templates for a tenant
 * @param filter - 'active' | 'deleted' | 'all' (default: 'all', excludes permanently deleted)
 */
export async function getScheduleTemplates(
  tenantId: string,
  filter: 'active' | 'deleted' | 'all' = 'all',
  serviceId?: string,
  staffId?: string
): Promise<ScheduleTemplate[]> {
  let query = supabaseAdmin
    .from('schedule_templates')
    .select('*, service:services(name), staff:staff(name)')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .order('day_of_week')
    .order('start_time');

  if (filter === 'active') {
    query = query.eq('active', true);
  } else if (filter === 'deleted') {
    query = query.eq('active', false);
  }

  if (serviceId) {
    query = query.eq('service_id', serviceId);
  }

  if (staffId) {
    query = query.eq('staff_id', staffId);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get schedule templates: ${error.message}`);
  }

  return data as ScheduleTemplate[];
}

/**
 * Gets a single schedule template by ID (excludes permanently deleted)
 */
export async function getScheduleTemplate(
  tenantId: string,
  templateId: string
): Promise<ScheduleTemplate | null> {
  const { data, error } = await supabaseAdmin
    .from('schedule_templates')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', templateId)
    .is('deleted_at', null)
    .single();

  if (error) return null;

  return data as ScheduleTemplate;
}

/**
 * Creates a new schedule template. Validates the service exists and the staff
 * member is qualified for it (same checks as manual bulk slot creation).
 */
export async function createScheduleTemplate(
  tenantId: string,
  input: CreateScheduleTemplateInput
): Promise<ScheduleTemplate> {
  const service = await getService(tenantId, input.service_id);
  if (!service) {
    throw new Error('Service not found');
  }

  await assertStaffQualified(tenantId, input.service_id, input.staff_id);

  const { data, error } = await supabaseAdmin
    .from('schedule_templates')
    .insert({
      tenant_id: tenantId,
      service_id: input.service_id,
      staff_id: input.staff_id,
      day_of_week: input.day_of_week,
      start_time: input.start_time,
      end_time: input.end_time,
      interval_min: input.interval_min ?? null,
      horizon_weeks: input.horizon_weeks ?? null,
      end_date: input.end_date ?? null,
      active: true,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create schedule template: ${error?.message}`);
  }

  return data as ScheduleTemplate;
}

/**
 * Updates a schedule template. Re-validates service/staff qualification if changed.
 */
export async function updateScheduleTemplate(
  tenantId: string,
  templateId: string,
  input: UpdateScheduleTemplateInput
): Promise<ScheduleTemplate> {
  if (input.service_id || input.staff_id) {
    const existing = await getScheduleTemplate(tenantId, templateId);
    if (!existing) {
      throw new Error('Schedule template not found');
    }

    const serviceId = input.service_id ?? existing.service_id;
    const staffId = input.staff_id ?? existing.staff_id;

    const service = await getService(tenantId, serviceId);
    if (!service) {
      throw new Error('Service not found');
    }

    await assertStaffQualified(tenantId, serviceId, staffId);
  }

  const { data, error } = await supabaseAdmin
    .from('schedule_templates')
    .update(input)
    .eq('tenant_id', tenantId)
    .eq('id', templateId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to update schedule template: ${error?.message}`);
  }

  return data as ScheduleTemplate;
}

/**
 * Deletes a schedule template (soft delete). Does NOT touch already-generated
 * slots (FREE or CONFIRMED) - only stops future generation from this template.
 */
export async function deleteScheduleTemplate(tenantId: string, templateId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('schedule_templates')
    .update({ active: false })
    .eq('tenant_id', tenantId)
    .eq('id', templateId);

  if (error) {
    throw new Error(`Failed to delete schedule template: ${error.message}`);
  }
}

/**
 * Restores a soft-deleted schedule template (sets active = true)
 */
export async function restoreScheduleTemplate(
  tenantId: string,
  templateId: string
): Promise<ScheduleTemplate> {
  const { data, error } = await supabaseAdmin
    .from('schedule_templates')
    .update({ active: true })
    .eq('tenant_id', tenantId)
    .eq('id', templateId)
    .is('deleted_at', null)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to restore schedule template: ${error?.message}`);
  }

  return data as ScheduleTemplate;
}

/**
 * Permanently deletes a schedule template (sets deleted_at timestamp)
 * Only works on already soft-deleted templates (active = false)
 */
export async function permanentDeleteScheduleTemplate(
  tenantId: string,
  templateId: string
): Promise<void> {
  const { data: template } = await supabaseAdmin
    .from('schedule_templates')
    .select('active')
    .eq('tenant_id', tenantId)
    .eq('id', templateId)
    .is('deleted_at', null)
    .single();

  if (!template) {
    throw new Error('Schedule template not found');
  }

  if (template.active) {
    throw new Error('Cannot permanently delete an active schedule template. Soft-delete it first.');
  }

  const { error } = await supabaseAdmin
    .from('schedule_templates')
    .update({ deleted_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('id', templateId);

  if (error) {
    throw new Error(`Failed to permanently delete schedule template: ${error.message}`);
  }
}

// -----------------------------------------------------------------------------
// schedule_exceptions CRUD
// -----------------------------------------------------------------------------

export async function getScheduleExceptions(tenantId: string): Promise<ScheduleException[]> {
  const { data, error } = await supabaseAdmin
    .from('schedule_exceptions')
    .select('*, staff:staff(name)')
    .eq('tenant_id', tenantId)
    .order('date_from', { ascending: false });

  if (error) {
    throw new Error(`Failed to get schedule exceptions: ${error.message}`);
  }

  return data as ScheduleException[];
}

/**
 * Creates a schedule exception (vacation / day off). Blocks if there are
 * already CONFIRMED bookings in range; otherwise deletes FREE slots in range
 * so the gap is reflected immediately.
 */
export async function createScheduleException(
  tenantId: string,
  input: CreateScheduleExceptionInput
): Promise<ScheduleException> {
  const staffId = input.staff_id ?? null;

  if (staffId) {
    const { data: staff } = await supabaseAdmin
      .from('staff')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('id', staffId)
      .is('deleted_at', null)
      .single();

    if (!staff) {
      throw new Error('Staff member not found');
    }
  }

  const rangeStart = createDateTime(input.date_from, '00:00').toISOString();
  const rangeEnd = createDateTime(addDaysToDateString(input.date_to, 1), '00:00').toISOString();

  let confirmedQuery = supabaseAdmin
    .from('slots')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('status', 'CONFIRMED')
    .gte('start_time', rangeStart)
    .lt('start_time', rangeEnd)
    .limit(1);

  if (staffId) {
    confirmedQuery = confirmedQuery.eq('staff_id', staffId);
  }

  const { data: confirmedSlots } = await confirmedQuery;

  if (confirmedSlots && confirmedSlots.length > 0) {
    throw new Error('Istnieją potwierdzone wizyty w tym okresie');
  }

  let freeSlotsQuery = supabaseAdmin
    .from('slots')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('status', 'FREE')
    .gte('start_time', rangeStart)
    .lt('start_time', rangeEnd);

  if (staffId) {
    freeSlotsQuery = freeSlotsQuery.eq('staff_id', staffId);
  }

  await freeSlotsQuery;

  const { data, error } = await supabaseAdmin
    .from('schedule_exceptions')
    .insert({
      tenant_id: tenantId,
      staff_id: staffId,
      date_from: input.date_from,
      date_to: input.date_to,
      reason: input.reason ?? null,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to create schedule exception: ${error?.message}`);
  }

  return data as ScheduleException;
}

export async function deleteScheduleException(tenantId: string, exceptionId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('schedule_exceptions')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('id', exceptionId);

  if (error) {
    throw new Error(`Failed to delete schedule exception: ${error.message}`);
  }
}

// -----------------------------------------------------------------------------
// Generation - reuses createSlotsBulk's per-day interval math, no duplication
// -----------------------------------------------------------------------------

function isDateExcepted(
  exceptions: ScheduleException[],
  staffId: string,
  dateStr: string
): boolean {
  return exceptions.some(
    (ex) =>
      (ex.staff_id === null || ex.staff_id === staffId) &&
      dateStr >= ex.date_from &&
      dateStr <= ex.date_to
  );
}

async function slotsExistForDay(
  tenantId: string,
  serviceId: string,
  staffId: string,
  dateStr: string
): Promise<boolean> {
  const dayStart = createDateTime(dateStr, '00:00');
  const dayEnd = createDateTime(addDaysToDateString(dateStr, 1), '00:00');

  const { count, error } = await supabaseAdmin
    .from('slots')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('service_id', serviceId)
    .eq('staff_id', staffId)
    .gte('start_time', dayStart.toISOString())
    .lt('start_time', dayEnd.toISOString());

  if (error) {
    throw new Error(`Failed to check existing slots: ${error.message}`);
  }

  return (count ?? 0) > 0;
}

async function generateSlotsForTemplateWithContext(
  tenantId: string,
  horizonWeeks: number,
  exceptions: ScheduleException[],
  template: ScheduleTemplate
): Promise<number> {
  if (!template.active) return 0;

  let generated = 0;
  const start = getStartOfDay();
  const end = addDays(start, (template.horizon_weeks ?? horizonWeeks) * 7);

  for (let d = start; d < end; d = addDays(d, 1)) {
    if (d.getDay() !== template.day_of_week) continue;

    const dateStr = formatDateYMD(d);

    // Szablon z data koncowa nie generuje terminow po tej dacie (wlacznie)
    if (template.end_date && dateStr > template.end_date) break;

    if (isDateExcepted(exceptions, template.staff_id, dateStr)) continue;

    const exists = await slotsExistForDay(tenantId, template.service_id, template.staff_id, dateStr);
    if (exists) continue;

    try {
      const created = await createSlotsBulk(tenantId, {
        service_id: template.service_id,
        staff_id: template.staff_id,
        date: dateStr,
        start_time: template.start_time.slice(0, 5),
        end_time: template.end_time.slice(0, 5),
        interval_min: template.interval_min ?? undefined,
      });
      generated += created.length;
    } catch (error) {
      console.error(
        `Failed to generate slots for template ${template.id} on ${dateStr}:`,
        error
      );
    }
  }

  return generated;
}

/**
 * Generates slots for a single template right now (used right after create/update
 * so the owner sees results immediately, without waiting for the cron tick).
 */
export async function generateSlotsForTemplate(
  tenantId: string,
  template: ScheduleTemplate
): Promise<number> {
  const tenant = await getTenant(tenantId);
  if (!tenant) return 0;

  const horizonWeeks =
    tenant.settings.scheduling?.generationHorizonWeeks ?? SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS;

  const exceptions = await getScheduleExceptions(tenantId);

  return generateSlotsForTemplateWithContext(tenantId, horizonWeeks, exceptions, template);
}

/**
 * Rolling-horizon generation across all tenants (called by CRON every 5 min).
 * Idempotent: re-running is cheap since slotsExistForDay skips already-generated days.
 */
export async function generateSlotsFromTemplates(): Promise<{ generated: number; errors: string[] }> {
  const errors: string[] = [];
  let generated = 0;

  const { data: tenants, error: tenantsError } = await supabaseAdmin
    .from('tenants')
    .select('id, settings');

  if (tenantsError || !tenants) {
    return { generated: 0, errors: [`Failed to list tenants: ${tenantsError?.message}`] };
  }

  for (const tenant of tenants as Array<Pick<Tenant, 'id' | 'settings'>>) {
    try {
      const horizonWeeks =
        tenant.settings?.scheduling?.generationHorizonWeeks ??
        SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS;

      const [{ data: templates, error: templatesError }, exceptions] = await Promise.all([
        supabaseAdmin
          .from('schedule_templates')
          .select('*')
          .eq('tenant_id', tenant.id)
          .eq('active', true)
          .is('deleted_at', null),
        getScheduleExceptions(tenant.id),
      ]);

      if (templatesError) {
        errors.push(`Tenant ${tenant.id}: ${templatesError.message}`);
        continue;
      }

      for (const template of (templates ?? []) as ScheduleTemplate[]) {
        generated += await generateSlotsForTemplateWithContext(
          tenant.id,
          horizonWeeks,
          exceptions,
          template
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Tenant ${tenant.id}: ${message}`);
    }
  }

  return { generated, errors };
}
