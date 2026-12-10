// =============================================================================
// Services (Zabiegi) Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getServices,
  getService,
  createService,
  updateService,
  deleteService,
  restoreService,
  permanentDeleteService,
} from '../services/service.service.js';

// Blank notes mean "none": stored as NULL
const prepNotes = z
  .string()
  .max(1000)
  .nullable()
  .optional()
  .transform((v) => (v == null || v.trim() === '' ? null : v.trim()));

const createServiceSchema = z.object({
  name: z.string().min(1).max(100),
  duration_min: z.number().int().min(5).max(480),
  buffer_min: z.number().int().min(0).max(240).optional(),
  prep_notes: prepNotes,
  price: z.number().min(0).max(100000).optional(),
  show_price: z.boolean().optional(),
});

const updateServiceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  duration_min: z.number().int().min(5).max(480).optional(),
  buffer_min: z.number().int().min(0).max(240).optional(),
  prep_notes: prepNotes,
  price: z.number().min(0).max(100000).optional().nullable(),
  show_price: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const servicesRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all services
  // Query params: filter=active|deleted|all (default: all)
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as { filter?: 'active' | 'deleted' | 'all'; active_only?: string };

    // Support legacy active_only param for backwards compatibility
    let filter: 'active' | 'deleted' | 'all' = query.filter || 'all';
    if (query.active_only === 'true') {
      filter = 'active';
    }

    const services = await getServices(tenantId, filter);

    return {
      success: true,
      data: { services },
    };
  });

  // Get single service
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    const service = await getService(tenantId, id);

    if (!service) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Service not found' },
      });
    }

    return {
      success: true,
      data: { service },
    };
  });

  // Create service
  fastify.post('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = createServiceSchema.parse(request.body);

      const service = await createService(tenantId, body);

      return reply.status(201).send({
        success: true,
        data: { service },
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
      throw error;
    }
  });

  // Update service
  fastify.patch('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = updateServiceSchema.parse(request.body);

      const service = await updateService(tenantId, id, body);

      return {
        success: true,
        data: { service },
      };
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
      throw error;
    }
  });

  // Delete service (soft delete - sets active = false)
  fastify.delete('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await deleteService(tenantId, id);

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes('future confirmed bookings')) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'HAS_BOOKINGS',
            message: 'Nie można usunąć zabiegu z przyszłymi rezerwacjami',
          },
        });
      }
      throw error;
    }
  });

  // Restore service (sets active = true)
  fastify.post('/:id/restore', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      const service = await restoreService(tenantId, id);

      return {
        success: true,
        data: { service },
      };
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'RESTORE_FAILED',
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  // Permanently delete service (sets deleted_at timestamp)
  fastify.delete('/:id/permanent', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await permanentDeleteService(tenantId, id);

      return {
        success: true,
        data: { permanentlyDeleted: true },
      };
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'PERMANENT_DELETE_FAILED',
            message: error.message,
          },
        });
      }
      throw error;
    }
  });
};
