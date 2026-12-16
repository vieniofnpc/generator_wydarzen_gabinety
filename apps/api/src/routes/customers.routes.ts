// =============================================================================
// Customers Routes (customer profile: notes, tags, visit history)
// =============================================================================

import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getCustomerList,
  getCustomerProfile,
  addCustomerNote,
  deleteCustomerNote,
  addCustomerTag,
  removeCustomerTag,
  getTagSuggestions,
  deleteCustomer,
  getCustomer,
  MAX_TAGS_PER_CUSTOMER,
} from '../services/customer.service.js';

const idParams = z.object({ id: z.string().uuid() });
const noteParams = z.object({ id: z.string().uuid(), noteId: z.string().uuid() });
const tagParams = z.object({ id: z.string().uuid(), tagId: z.string().uuid() });

const noteSchema = z.object({ body: z.string().trim().min(1).max(2000) });
const tagSchema = z.object({ name: z.string().trim().min(1).max(30) });

const ERRORS: Record<string, { status: number; code: string; message: string }> = {
  'Customer not found': { status: 404, code: 'NOT_FOUND', message: 'Nie znaleziono klientki' },
  'Note not found': { status: 404, code: 'NOT_FOUND', message: 'Nie znaleziono notatki' },
  'Tag not found': { status: 404, code: 'NOT_FOUND', message: 'Nie znaleziono tagu' },
  'Too many tags': {
    status: 400,
    code: 'TOO_MANY_TAGS',
    message: `Klientka może mieć maksymalnie ${MAX_TAGS_PER_CUSTOMER} tagów`,
  },
};

function sendError(reply: FastifyReply, error: unknown) {
  const known = error instanceof Error ? ERRORS[error.message] : undefined;
  if (!known) throw error;
  return reply.status(known.status).send({
    success: false,
    error: { code: known.code, message: known.message },
  });
}

function badRequest(reply: FastifyReply, message: string) {
  return reply.status(400).send({ success: false, error: { code: 'VALIDATION_ERROR', message } });
}

export const customersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', requireAuth);

  // List customers with tags and visit counters (?search= matches name or phone)
  fastify.get('/', async (request) => {
    const tenantId = getTenantId(request);
    const { search } = request.query as { search?: string };
    const customers = await getCustomerList(tenantId, search?.slice(0, 100));
    return { success: true, data: { customers } };
  });

  // Tags already used in the salon (autocomplete)
  fastify.get('/tags', async (request) => {
    const tenantId = getTenantId(request);
    return { success: true, data: { tags: await getTagSuggestions(tenantId) } };
  });

  // Full profile
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) return badRequest(reply, 'Nieprawidłowy identyfikator');

    const profile = await getCustomerProfile(tenantId, params.data.id);
    if (!profile) return sendError(reply, new Error('Customer not found'));
    return { success: true, data: profile };
  });

  fastify.post('/:id/notes', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = idParams.safeParse(request.params);
    const body = noteSchema.safeParse(request.body);
    if (!params.success || !body.success) return badRequest(reply, 'Notatka musi mieć od 1 do 2000 znaków');

    try {
      const note = await addCustomerNote(tenantId, params.data.id, body.data.body);
      return reply.status(201).send({ success: true, data: { note } });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  fastify.delete('/:id/notes/:noteId', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = noteParams.safeParse(request.params);
    if (!params.success) return badRequest(reply, 'Nieprawidłowy identyfikator');

    try {
      await deleteCustomerNote(tenantId, params.data.id, params.data.noteId);
      return { success: true, data: { deleted: true } };
    } catch (error) {
      return sendError(reply, error);
    }
  });

  fastify.post('/:id/tags', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = idParams.safeParse(request.params);
    const body = tagSchema.safeParse(request.body);
    if (!params.success || !body.success) return badRequest(reply, 'Tag musi mieć od 1 do 30 znaków');

    try {
      const tag = await addCustomerTag(tenantId, params.data.id, body.data.name);
      return reply.status(201).send({ success: true, data: { tag } });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  fastify.delete('/:id/tags/:tagId', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = tagParams.safeParse(request.params);
    if (!params.success) return badRequest(reply, 'Nieprawidłowy identyfikator');

    try {
      await removeCustomerTag(tenantId, params.data.id, params.data.tagId);
      return { success: true, data: { deleted: true } };
    } catch (error) {
      return sendError(reply, error);
    }
  });

  // Deletes the customer with notes, tags and bookings (active bookings are cancelled
  // and their slots released first; the customer is NOT notified)
  fastify.delete('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) return badRequest(reply, 'Nieprawidłowy identyfikator');

    if (!(await getCustomer(tenantId, params.data.id))) {
      return sendError(reply, new Error('Customer not found'));
    }

    await deleteCustomer(tenantId, params.data.id);
    return { success: true, data: { deleted: true } };
  });
};
