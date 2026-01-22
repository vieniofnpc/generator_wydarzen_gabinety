// =============================================================================
// Authentication Middleware
// =============================================================================

import type { FastifyRequest, FastifyReply } from 'fastify';
import { supabaseAdmin } from '../lib/supabase.js';

export interface AuthenticatedRequest extends FastifyRequest {
  userId: string;
  tenantId: string;
}

/**
 * Middleware to verify JWT and attach user/tenant info to request
 */
export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return reply.status(401).send({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Missing or invalid authorization header' },
    });
  }

  const token = authHeader.replace('Bearer ', '');

  try {
    // Verify the JWT with Supabase
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return reply.status(401).send({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
      });
    }

    // Get user's tenant
    const { data: userData, error: userError } = await supabaseAdmin
      .from('users')
      .select('tenant_id')
      .eq('id', user.id)
      .single();

    if (userError || !userData) {
      return reply.status(401).send({
        success: false,
        error: { code: 'NO_TENANT', message: 'User has no associated tenant' },
      });
    }

    // Attach to request
    (request as AuthenticatedRequest).userId = user.id;
    (request as AuthenticatedRequest).tenantId = userData.tenant_id;
  } catch (error) {
    console.error('Auth error:', error);
    return reply.status(500).send({
      success: false,
      error: { code: 'AUTH_ERROR', message: 'Authentication failed' },
    });
  }
}

/**
 * Extracts tenant ID from request (for authenticated routes)
 */
export function getTenantId(request: FastifyRequest): string {
  return (request as AuthenticatedRequest).tenantId;
}

/**
 * Extracts user ID from request (for authenticated routes)
 */
export function getUserId(request: FastifyRequest): string {
  return (request as AuthenticatedRequest).userId;
}
