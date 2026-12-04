// =============================================================================
// SlotBot API Server (local / long-running process)
// On Vercel the app is served by api/index.ts instead.
// =============================================================================

import { env } from './config/env.js';
import { buildApp } from './app.js';

async function start() {
  const fastify = await buildApp();

  try {
    const port = parseInt(env.PORT, 10);
    const host = env.HOST;

    await fastify.listen({ port, host });

    console.log(`SlotBot API running at http://${host}:${port} (${env.NODE_ENV})`);
  } catch (error) {
    fastify.log.error(error);
    process.exit(1);
  }

  const shutdown = async () => {
    console.log('\nShutting down gracefully...');
    await fastify.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
