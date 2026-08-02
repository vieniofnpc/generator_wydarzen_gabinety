// =============================================================================
// Schedule Templates (Cykliczne szablony grafiku) Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import { isValidTimeFormat } from '@slotbot/shared';
import {
  getScheduleTemplates,
  getScheduleTemplate,
  createScheduleTemplate,
  updateScheduleTemplate,
  deleteScheduleTemplate,
  restoreScheduleTemplate,
  permanentDeleteScheduleTemplate,
  generateSlotsForTemplate,
} from '../services/schedule-template.service.js';

const createScheduleTemplateSchema = z.object({
  service_id: z.string().uuid(),
  staff_id: z.string().uuid(),
  day_of_week: z.number().int().min(0).max(6),
  start_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)'),
  end_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)'),
  interval_min: z.number().int().min(5).max(480).optional(),
});

const updateScheduleTemplateSchema = z.object({
  service_id: z.string().uuid().optional(),
  staff_id: z.string().uuid().optional(),
  day_of_week: z.number().int().min(0).max(6).optional(),
  start_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)').optional(),
  end_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)').optional(),
  interval_min: z.number().int().min(5).max(480).nullable().optional(),
  active: z.boolean().optional(),
});

export const scheduleTemplatesRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all schedule templates
  // Query params: filter=active|deleted|all (default: all), service_id, staff_id
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as {
      filter?: 'active' | 'deleted' | 'all';
      service_id?: string;
      staff_id?: string;
    };

    const templates = await getScheduleTemplates(
      tenantId,
      query.filter || 'all',
      query.service_id,
      query.staff_id
    );

    return {
      success: true,
      data: { templates },
    };
  });

  // Get single schedule template
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    const template = await getScheduleTemplate(tenantId, id);

    if (!template) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Schedule template not found' },
      });
    }

    return {
      success: true,
      data: { template },
    };
  });

  // Create schedule template - also generates slots immediately for the rolling horizon
  fastify.post('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = createScheduleTemplateSchema.parse(request.body);

      const template = await createScheduleTemplate(tenantId, body);
      const generated = await generateSlotsForTemplate(tenantId, template);

      return reply.status(201).send({
        success: true,
        data: { template, generated },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors },
        });
      }
      if (error instanceof Error && error.message === 'Service not found') {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Service not found' },
        });
      }
      if (error instanceof Error && error.message.includes('not assigned to this service')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'STAFF_NOT_QUALIFIED', message: error.message },
        });
      }
      throw error;
    }
  });

  // Update schedule template - re-generates slots for the rolling horizon
  fastify.patch('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = updateScheduleTemplateSchema.parse(request.body);

      const template = await updateScheduleTemplate(tenantId, id, body);
      const generated = template.active ? await generateSlotsForTemplate(tenantId, template) : 0;

      return {
        success: true,
        data: { template, generated },
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors },
        });
      }
      if (error instanceof Error && error.message === 'Service not found') {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Service not found' },
        });
      }
      if (error instanceof Error && error.message.includes('not assigned to this service')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'STAFF_NOT_QUALIFIED', message: error.message },
        });
      }
      throw error;
    }
  });

  // Delete schedule template (soft delete - stops future generation only)
  fastify.delete('/:id', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    await deleteScheduleTemplate(tenantId, id);

    return {
      success: true,
      data: { deleted: true },
    };
  });

  // Restore schedule template (sets active = true)
  fastify.post('/:id/restore', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      const template = await restoreScheduleTemplate(tenantId, id);

      return {
        success: true,
        data: { template },
      };
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: { code: 'RESTORE_FAILED', message: error.message },
        });
      }
      throw error;
    }
  });

  // Permanently delete schedule template
  fastify.delete('/:id/permanent', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await permanentDeleteScheduleTemplate(tenantId, id);

      return {
        success: true,
        data: { permanentlyDeleted: true },
      };
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: { code: 'PERMANENT_DELETE_FAILED', message: error.message },
        });
      }
      throw error;
    }
  });
};
