// =============================================================================
// Schedule Exceptions (Wyjatki - urlopy, dni wolne) Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import { isValidDateFormat } from '@slotbot/shared';
import {
  getScheduleExceptions,
  createScheduleException,
  deleteScheduleException,
} from '../services/schedule-template.service.js';

const createScheduleExceptionSchema = z.object({
  staff_id: z.string().uuid().nullable().optional(),
  date_from: z.string().refine(isValidDateFormat, 'Invalid date format (YYYY-MM-DD)'),
  date_to: z.string().refine(isValidDateFormat, 'Invalid date format (YYYY-MM-DD)'),
  reason: z.string().max(200).optional(),
});

export const scheduleExceptionsRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all schedule exceptions
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const exceptions = await getScheduleExceptions(tenantId);

    return {
      success: true,
      data: { exceptions },
    };
  });

  // Create schedule exception - blocks if confirmed bookings exist in range,
  // otherwise deletes FREE slots in range immediately
  fastify.post('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = createScheduleExceptionSchema.parse(request.body);

      const exception = await createScheduleException(tenantId, body);

      return reply.status(201).send({
        success: true,
        data: { exception },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors },
        });
      }
      if (error instanceof Error && error.message === 'Staff member not found') {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Staff member not found' },
        });
      }
      if (error instanceof Error && error.message.includes('potwierdzone wizyty')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'HAS_CONFIRMED_BOOKINGS', message: error.message },
        });
      }
      throw error;
    }
  });

  // Delete schedule exception
  fastify.delete('/:id', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    await deleteScheduleException(tenantId, id);

    return {
      success: true,
      data: { deleted: true },
    };
  });
};
