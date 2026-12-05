// =============================================================================
// Waitlist Routes (customers waiting for a free slot - salon panel)
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import { getWaitlist, updateWaitlistStatus } from '../services/waitlist.service.js';

const listQuerySchema = z.object({
  status: z.enum(['WAITING', 'NOTIFIED', 'EXPIRED', 'CANCELLED', 'CONTACTED']).optional(),
});

const updateSchema = z.object({
  status: z.enum(['CONTACTED', 'CANCELLED']),
});

const idParamSchema = z.object({ id: z.string().uuid() });

export const waitlistRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', requireAuth);

  // List waitlist entries
  fastify.get('/', async (request, reply) => {
    const parsed = listQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input',
          details: parsed.error.errors,
        },
      });
    }

    const entries = await getWaitlist(getTenantId(request), parsed.data.status);
    return { success: true, data: { entries } };
  });

  // Mark an entry as contacted / cancelled
  fastify.patch('/:id', async (request, reply) => {
    const params = idParamSchema.safeParse(request.params);
    const body = updateSchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid input' },
      });
    }

    const updated = await updateWaitlistStatus(
      getTenantId(request),
      params.data.id,
      body.data.status
    );

    if (!updated) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Waitlist entry not found' },
      });
    }

    return { success: true, data: { id: params.data.id, status: body.data.status } };
  });
};
