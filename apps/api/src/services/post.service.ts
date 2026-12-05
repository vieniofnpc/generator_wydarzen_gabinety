// =============================================================================
// Post Generation Service
// Handles template rendering and post generation for Facebook
// =============================================================================

import { supabaseAdmin } from '../lib/supabase.js';
import type {
  PostTemplate,
  GeneratedPost,
  PostTemplateStructure,
  PostTemplateRules,
  GeneratePostInput,
  Slot,
  Service,
} from '@slotbot/shared';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import 'dayjs/locale/pl.js';
import { DEFAULT_TIMEZONE } from '@slotbot/shared';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.locale('pl');

// -----------------------------------------------------------------------------
// Template Helpers
// -----------------------------------------------------------------------------

/**
 * Formats date according to specified format
 */
function formatDate(date: string, format: 'long_pl' | 'short_pl'): string {
  const d = dayjs(date);
  if (format === 'long_pl') {
    // "Sobota, 24 stycznia 2026"
    return d.format('dddd, D MMMM YYYY');
  } else {
    // "24.01 (sobota)"
    return `${d.format('DD.MM')} (${d.format('dddd')})`;
  }
}

/**
 * Formats slot time range
 */
function formatSlotTime(slot: Slot): string {
  // The server runs in UTC: slot instants must be shown in Warsaw time
  const start = dayjs(slot.start_time).tz(DEFAULT_TIMEZONE).format('HH:mm');
  const end = dayjs(slot.end_time).tz(DEFAULT_TIMEZONE).format('HH:mm');
  return `${start}–${end}`;
}

/**
 * Renders a template with given data
 */
function renderTemplate(
  structure: PostTemplateStructure,
  rules: PostTemplateRules,
  service: Service,
  date: string,
  slots: Slot[]
): string {
  const lines: string[] = [];

  // Sort slots
  const sortedSlots = [...slots].sort((a, b) => {
    const timeA = new Date(a.start_time).getTime();
    const timeB = new Date(b.start_time).getTime();
    return rules.sort === 'asc' ? timeA - timeB : timeB - timeA;
  });

  // Limit slots
  const displaySlots = sortedSlots.slice(0, rules.max_slots);
  const hasOverflow = sortedSlots.length > rules.max_slots;

  // Header
  const header = structure.header
    .replace('{{service_name}}', service.name);
  lines.push(header);
  lines.push('');

  // Date line
  const dateLabel = formatDate(date, rules.date_format);
  const dateLine = structure.date_line
    .replace('{{date_label}}', dateLabel)
    .replace('{{date_short}}', `${dayjs(date).format('DD.MM')} (${dayjs(date).format('dddd')})`);
  lines.push(dateLine);

  // Slots block
  const slotsBlock = structure.slots_block;

  if (slotsBlock.type === 'list') {
    // List format (bullet points)
    if (slotsBlock.prefix) {
      lines.push(slotsBlock.prefix);
    }
    displaySlots.forEach((slot) => {
      const slotLine = slotsBlock.item.replace('{{slot}}', formatSlotTime(slot));
      lines.push(slotLine);
    });
    if (hasOverflow) {
      lines.push(slotsBlock.overflow);
    }
  } else if (slotsBlock.type === 'inline') {
    // Inline format (separated by | or similar)
    const slotStrings = displaySlots.map((slot) => formatSlotTime(slot));
    let inlineSlots = slotsBlock.prefix + slotStrings.join(slotsBlock.separator || ' | ');
    if (hasOverflow) {
      inlineSlots += ` ${slotsBlock.overflow}`;
    }
    lines.push(inlineSlots);
  }

  lines.push('');

  // Emotion line (optional, for sales style)
  if (structure.emotion_line) {
    lines.push(structure.emotion_line);
    lines.push('');
  }

  // CTA
  lines.push(structure.cta);

  return lines.join('\n');
}

// -----------------------------------------------------------------------------
// Database Operations
// -----------------------------------------------------------------------------

/**
 * Gets all active post templates
 */
export async function getPostTemplates(): Promise<PostTemplate[]> {
  const { data, error } = await supabaseAdmin
    .from('post_templates')
    .select('*')
    .eq('is_active', true)
    .eq('channel', 'facebook')
    .order('style');

  if (error) {
    throw new Error(`Failed to get post templates: ${error.message}`);
  }

  return data as PostTemplate[];
}

/**
 * Gets a single post template by ID
 */
export async function getPostTemplate(templateId: string): Promise<PostTemplate | null> {
  const { data, error } = await supabaseAdmin
    .from('post_templates')
    .select('*')
    .eq('id', templateId)
    .single();

  if (error) return null;

  return data as PostTemplate;
}

/**
 * Generates a post from a template and slots
 */
export async function generatePost(
  tenantId: string,
  input: GeneratePostInput
): Promise<GeneratedPost> {
  // Get template
  const template = await getPostTemplate(input.template_id);
  if (!template) {
    throw new Error('Template not found');
  }

  // Get service
  const { data: service, error: serviceError } = await supabaseAdmin
    .from('services')
    .select('*')
    .eq('id', input.service_id)
    .single();

  if (serviceError || !service) {
    throw new Error('Service not found');
  }

  // Get slots
  const { data: slots, error: slotsError } = await supabaseAdmin
    .from('slots')
    .select('*')
    .in('id', input.slot_ids)
    .eq('tenant_id', tenantId);

  if (slotsError || !slots || slots.length === 0) {
    throw new Error('Slots not found');
  }

  // Render the post content
  const content = renderTemplate(
    template.structure_json as PostTemplateStructure,
    template.rules_json as PostTemplateRules,
    service as Service,
    input.date,
    slots as Slot[]
  );

  // Check if post already exists for this combination
  const { data: existingPost } = await supabaseAdmin
    .from('generated_posts')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('template_id', input.template_id)
    .eq('service_id', input.service_id)
    .eq('date', input.date)
    .single();

  if (existingPost) {
    // Update existing post
    const { data: updatedPost, error: updateError } = await supabaseAdmin
      .from('generated_posts')
      .update({
        content,
        slot_ids: input.slot_ids,
        status: 'draft',
        metadata: {
          service_name: service.name,
          slots_count: slots.length,
          generated_at: new Date().toISOString(),
        },
      })
      .eq('id', existingPost.id)
      .select()
      .single();

    if (updateError || !updatedPost) {
      throw new Error(`Failed to update post: ${updateError?.message}`);
    }

    return updatedPost as GeneratedPost;
  }

  // Create new post
  const { data: newPost, error: insertError } = await supabaseAdmin
    .from('generated_posts')
    .insert({
      tenant_id: tenantId,
      template_id: input.template_id,
      service_id: input.service_id,
      date: input.date,
      content,
      status: 'draft',
      slot_ids: input.slot_ids,
      metadata: {
        service_name: service.name,
        slots_count: slots.length,
        generated_at: new Date().toISOString(),
      },
    })
    .select()
    .single();

  if (insertError || !newPost) {
    throw new Error(`Failed to create post: ${insertError?.message}`);
  }

  return newPost as GeneratedPost;
}

/**
 * Updates post status (e.g., marking as copied)
 */
export async function updatePostStatus(
  tenantId: string,
  postId: string,
  status: 'draft' | 'copied'
): Promise<GeneratedPost> {
  const updateData: Record<string, unknown> = { status };

  if (status === 'copied') {
    updateData.copied_at = new Date().toISOString();
  }

  const { data, error } = await supabaseAdmin
    .from('generated_posts')
    .update(updateData)
    .eq('id', postId)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to update post status: ${error?.message}`);
  }

  return data as GeneratedPost;
}

/**
 * Gets generated posts for a tenant
 */
export async function getGeneratedPosts(
  tenantId: string,
  filters?: { service_id?: string; date?: string; status?: 'draft' | 'copied' }
): Promise<GeneratedPost[]> {
  let query = supabaseAdmin
    .from('generated_posts')
    .select('*, template:post_templates(*)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (filters?.service_id) {
    query = query.eq('service_id', filters.service_id);
  }
  if (filters?.date) {
    query = query.eq('date', filters.date);
  }
  if (filters?.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to get generated posts: ${error.message}`);
  }

  return data as GeneratedPost[];
}
