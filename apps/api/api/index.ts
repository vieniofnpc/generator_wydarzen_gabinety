// =============================================================================
// Vercel serverless entrypoint - all routes are rewritten here (vercel.json)
// =============================================================================

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

let appPromise: Promise<FastifyInstance> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  appPromise ??= buildApp().then(async (app) => {
    await app.ready();
    return app;
  });
  const app = await appPromise;
  app.server.emit('request', req, res);
}
