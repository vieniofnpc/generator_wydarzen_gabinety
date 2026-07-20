// =============================================================================
// Posts Routes
// Handles post templates and generated posts
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getPostTemplates,
  generatePost,
  updatePostStatus,
  getGeneratedPosts,
} from '../services/post.service.js';

const generatePostSchema = z.object({
  template_id: z.string().uuid(),
  service_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
  slot_ids: z.array(z.string().uuid()).min(1),
});

const updateStatusSchema = z.object({
  status: z.enum(['draft', 'copied']),
});

export const postsRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all active post templates
  fastify.get('/templates', async (_request, _reply) => {
    const templates = await getPostTemplates();

    return {
      success: true,
      data: { templates },
    };
  });

  // Generate a post from template
  fastify.post('/generate', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = generatePostSchema.parse(request.body);

      const post = await generatePost(tenantId, body);

      return {
        success: true,
        data: { post },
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
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'GENERATION_FAILED',
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  // Update post status (e.g., mark as copied)
  fastify.patch('/:id/status', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = updateStatusSchema.parse(request.body);

      const post = await updatePostStatus(tenantId, id, body.status);

      return {
        success: true,
        data: { post },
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
      if (error instanceof Error) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'UPDATE_FAILED',
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  // Get generated posts (with optional filters)
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as {
      service_id?: string;
      date?: string;
      status?: 'draft' | 'copied';
    };

    const posts = await getGeneratedPosts(tenantId, query);

    return {
      success: true,
      data: { posts },
    };
  });
};
