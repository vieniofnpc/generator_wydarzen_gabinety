// =============================================================================
// CRON Routes (for Vercel Cron Jobs)
// =============================================================================

import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env.js';
import { runScheduledTasks } from '../services/scheduler.service.js';

export const cronRoutes: FastifyPluginAsync = async (fastify) => {
  // CRON endpoint - called every 5 minutes by Supabase pg_cron (pg_net).
  // Vercel Hobby only allows daily crons, so it is not triggered by Vercel Cron.
  // Accepts POST and GET (Vercel Cron sends GET). Protected by CRON_SECRET.
  const runCron = async (request: FastifyRequest, reply: FastifyReply) => {
    // Verify cron secret in production (required - fail closed)
    if (env.NODE_ENV === 'production') {
      const authHeader = request.headers.authorization;
      const cronSecret = process.env.CRON_SECRET;

      if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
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
  };
  fastify.post('/run', runCron);
  fastify.get('/run', runCron);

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
