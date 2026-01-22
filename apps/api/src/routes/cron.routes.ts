// =============================================================================
// CRON Routes (for Vercel Cron Jobs)
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { env } from '../config/env.js';
import { runScheduledTasks } from '../services/scheduler.service.js';

export const cronRoutes: FastifyPluginAsync = async (fastify) => {
  // CRON endpoint - called by Vercel Cron every 5 minutes
  // This should be protected by Vercel's CRON_SECRET in production
  fastify.post('/run', async (request, reply) => {
    // Verify cron secret in production
    if (env.NODE_ENV === 'production') {
      const authHeader = request.headers.authorization;
      const cronSecret = process.env.CRON_SECRET;

      if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
        return reply.status(401).send({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Invalid cron secret' },
        });
      }
    }

    console.log('Running scheduled tasks...');
    const result = await runScheduledTasks();
    console.log('Scheduled tasks completed:', result);

    return {
      success: true,
      data: result,
    };
  });

  // Health check for cron
  fastify.get('/health', async () => {
    return {
      success: true,
      data: {
        status: 'healthy',
        timestamp: new Date().toISOString(),
      },
    };
  });
};
