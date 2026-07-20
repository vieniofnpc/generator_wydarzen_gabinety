// =============================================================================
// Slots (Terminy) Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getSlots,
  getSlot,
  createSlot,
  createSlotsBulk,
  deleteSlot,
} from '../services/slot.service.js';
import { isValidDateFormat, isValidTimeFormat } from '@slotbot/shared';

const createSlotSchema = z.object({
  service_id: z.string().uuid(),
  staff_id: z.string().uuid(),
  start_time: z.string().datetime(),
  end_time: z.string().datetime(),
});

const bulkCreateSchema = z.object({
  service_id: z.string().uuid(),
  staff_id: z.string().uuid(),
  date: z.string().refine(isValidDateFormat, 'Invalid date format (YYYY-MM-DD)'),
  start_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)'),
  end_time: z.string().refine(isValidTimeFormat, 'Invalid time format (HH:MM)'),
  interval_min: z.number().int().min(5).max(480).optional(),
});

export const slotsRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get slots with filters
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as {
      service_id?: string;
      staff_id?: string;
      date_from?: string;
      date_to?: string;
      status?: 'FREE' | 'LOCKED' | 'CONFIRMED';
    };

    const slots = await getSlots(tenantId, {
      serviceId: query.service_id,
      staffId: query.staff_id,
      dateFrom: query.date_from,
      dateTo: query.date_to,
      status: query.status,
      includeService: true,
    });

    return {
      success: true,
      data: { slots },
    };
  });

  // Get single slot
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    const slot = await getSlot(tenantId, id);

    if (!slot) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Slot not found' },
      });
    }

    return {
      success: true,
      data: { slot },
    };
  });

  // Create single slot
  fastify.post('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = createSlotSchema.parse(request.body);

      const slot = await createSlot(tenantId, body);

      return reply.status(201).send({
        success: true,
        data: { slot },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input',
            details: error.errors,
          },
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

  // Bulk create slots
  fastify.post('/bulk', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = bulkCreateSchema.parse(request.body);

      const slots = await createSlotsBulk(tenantId, body);

      return reply.status(201).send({
        success: true,
        data: {
          created: slots.length,
          slots,
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input',
            details: error.errors,
          },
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

  // Delete slot
  fastify.delete('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await deleteSlot(tenantId, id);

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes('CONFIRMED')) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'SLOT_CONFIRMED',
            message: 'Nie można usunąć potwierdzonego slotu',
          },
        });
      }
      throw error;
    }
  });
};
