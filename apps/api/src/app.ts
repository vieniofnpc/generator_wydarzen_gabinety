// =============================================================================
// SlotBot API app factory
// Builds the Fastify instance. Shared by the local server (index.ts) and the
// Vercel serverless function (api/index.ts).
// =============================================================================

import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';

import { env, isDev } from './config/env.js';
import { authRoutes } from './routes/auth.routes.js';
import { tenantRoutes } from './routes/tenant.routes.js';
import { servicesRoutes } from './routes/services.routes.js';
import { staffRoutes } from './routes/staff.routes.js';
import { slotsRoutes } from './routes/slots.routes.js';
import { scheduleTemplatesRoutes } from './routes/schedule-templates.routes.js';
import { scheduleExceptionsRoutes } from './routes/schedule-exceptions.routes.js';
import { bookingsRoutes } from './routes/bookings.routes.js';
import { dashboardRoutes } from './routes/dashboard.routes.js';
import { webhookRoutes } from './routes/webhook.routes.js';
import { cronRoutes } from './routes/cron.routes.js';
import { postsRoutes } from './routes/posts.routes.js';
import { waitlistRoutes } from './routes/waitlist.routes.js';
import { customersRoutes } from './routes/customers.routes.js';

export async function buildApp(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: {
      level: isDev ? 'info' : 'warn',
      transport: isDev
        ? {
            target: 'pino-pretty',
            options: {
              translateTime: 'HH:MM:ss Z',
              ignore: 'pid,hostname',
            },
          }
        : undefined,
    },
  });

  // CORS: the web app origin (WEB_URL) plus localhost in development
  await fastify.register(cors, {
    origin: isDev
      ? ['http://localhost:3000', 'http://localhost:3001', env.WEB_URL]
      : [env.WEB_URL],
    credentials: true,
  });

  // Security headers
  await fastify.register(helmet, {
    contentSecurityPolicy: false,
  });

  // Rate limiting
  await fastify.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    // Skip rate limiting for webhook (Facebook retries) and cron
    allowList: (request) => {
      const url = request.url ?? '';
      return url.startsWith('/webhook') || url.startsWith('/cron');
    },
  });

  // Sensible defaults (error handlers, etc.)
  await fastify.register(sensible);

  // Enable raw body for webhook signature validation
  // Note: with parseAs:'string', Fastify passes the FastifyRequest (not IncomingMessage) as first arg
  fastify.decorateRequest('rawBody', null);
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (req, body, done) => {
      try {
        (req as any).rawBody = body;
        const bodyStr = (body as string).trim();
        const json = bodyStr ? JSON.parse(bodyStr) : {};
        done(null, json);
      } catch (err) {
        done(err as Error, undefined);
      }
    }
  );

  // Health check
  fastify.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  }));

  // API routes (v1)
  await fastify.register(
    async (api) => {
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(tenantRoutes, { prefix: '/tenant' });
      await api.register(servicesRoutes, { prefix: '/services' });
      await api.register(staffRoutes, { prefix: '/staff' });
      await api.register(slotsRoutes, { prefix: '/slots' });
      await api.register(scheduleTemplatesRoutes, { prefix: '/schedule-templates' });
      await api.register(scheduleExceptionsRoutes, { prefix: '/schedule-exceptions' });
      await api.register(bookingsRoutes, { prefix: '/bookings' });
      await api.register(dashboardRoutes, { prefix: '/dashboard' });
      await api.register(postsRoutes, { prefix: '/posts' });
      await api.register(waitlistRoutes, { prefix: '/waitlist' });
      await api.register(customersRoutes, { prefix: '/customers' });
    },
    { prefix: '/api/v1' }
  );

  // Webhook routes (no prefix for Facebook compatibility)
  await fastify.register(webhookRoutes, { prefix: '/webhook' });

  // CRON routes
  await fastify.register(cronRoutes, { prefix: '/cron' });

  // Error handler
  fastify.setErrorHandler((error, _request, reply) => {
    fastify.log.error(error);

    // Don't expose internal errors in production
    const statusCode = error.statusCode ?? 500;
    const message = statusCode === 500 && !isDev
      ? 'Internal Server Error'
      : error.message;

    reply.status(statusCode).send({
      success: false,
      error: {
        code: error.code || 'INTERNAL_ERROR',
        message,
        ...(isDev && { stack: error.stack }),
      },
    });
  });

  // Not found handler
  fastify.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
      },
    });
  });

  return fastify;
}
