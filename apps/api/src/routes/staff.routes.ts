// =============================================================================
// Staff (Pracownicy) Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getStaff,
  getStaffMember,
  createStaff,
  updateStaff,
  deleteStaff,
  restoreStaff,
  permanentDeleteStaff,
  getStaffServiceIds,
  setStaffServices,
  attachServices,
} from '../services/staff.service.js';

const createStaffSchema = z.object({
  name: z.string().min(1).max(100),
  service_ids: z.array(z.string().uuid()).max(200).optional(),
});

const updateStaffSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  active: z.boolean().optional(),
});

const setStaffServicesSchema = z.object({
  service_ids: z.array(z.string().uuid()),
});

export const staffRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all staff
  // Query params: filter=active|deleted|all (default: all), service_id (only staff qualified for this service)
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as { filter?: 'active' | 'deleted' | 'all'; service_id?: string };

    const staff = await getStaff(tenantId, query.filter || 'all', query.service_id);

    return {
      success: true,
      data: { staff: await attachServices(staff) },
    };
  });

  // Get single staff member
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    const staff = await getStaffMember(tenantId, id);

    if (!staff) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Staff member not found' },
      });
    }

    return {
      success: true,
      data: { staff },
    };
  });

  // Create staff member
  fastify.post('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = createStaffSchema.parse(request.body);

      const staff = await createStaff(tenantId, body);

      return reply.status(201).send({
        success: true,
        data: { staff },
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('services not found')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'SERVICE_NOT_FOUND', message: error.message },
        });
      }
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

  // Update staff member
  fastify.patch('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = updateStaffSchema.parse(request.body);

      const staff = await updateStaff(tenantId, id, body);

      return {
        success: true,
        data: { staff },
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

  // Delete staff member (soft delete - sets active = false)
  fastify.delete('/:id', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await deleteStaff(tenantId, id);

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
            message: 'Nie można usunąć pracownicy z przyszłymi rezerwacjami',
          },
        });
      }
      throw error;
    }
  });

  // Restore staff member (sets active = true)
  fastify.post('/:id/restore', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      const staff = await restoreStaff(tenantId, id);

      return {
        success: true,
        data: { staff },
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

  // Permanently delete staff member (sets deleted_at timestamp)
  fastify.delete('/:id/permanent', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      await permanentDeleteStaff(tenantId, id);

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

  // Get services assigned to a staff member
  fastify.get('/:id/services', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };

      const service_ids = await getStaffServiceIds(tenantId, id);

      return {
        success: true,
        data: { service_ids },
      };
    } catch (error) {
      if (error instanceof Error && error.message === 'Staff member not found') {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Staff member not found' },
        });
      }
      throw error;
    }
  });

  // Replace the set of services a staff member is assigned to
  fastify.patch('/:id/services', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = setStaffServicesSchema.parse(request.body);

      await setStaffServices(tenantId, id, body.service_ids);

      return {
        success: true,
        data: { service_ids: body.service_ids },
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
      if (error instanceof Error && error.message === 'Staff member not found') {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Staff member not found' },
        });
      }
      if (error instanceof Error && error.message.includes('not found for this tenant')) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_SERVICES', message: error.message },
        });
      }
      throw error;
    }
  });
};
