// =============================================================================
// Auth Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { supabaseAdmin, supabase } from '../lib/supabase.js';
import { createTenant } from '../services/tenant.service.js';
import { env } from '../config/env.js';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  salonName: z.string().min(1).max(100),
  acceptTerms: z.boolean().refine((val) => val === true, {
    message: 'Musisz zaakceptować Regulamin i Politykę Prywatności',
  }),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  // Register new user + tenant
  fastify.post('/register', async (request, reply) => {
    try {
      const body = registerSchema.parse(request.body);

      // Create user in Supabase Auth using signUp (automatically sends verification email)
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: body.email,
        password: body.password,
        options: {
          emailRedirectTo: `${env.WEB_URL}/auth/callback`,
          data: {
            salon_name: body.salonName,
          },
        },
      });

      if (authError) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'REGISTRATION_FAILED',
            message: authError.message,
          },
        });
      }

      // Check if user already exists (signUp returns user with empty identities)
      if (authData.user && authData.user.identities?.length === 0) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'USER_EXISTS',
            message: 'Użytkownik z tym adresem email już istnieje',
          },
        });
      }

      if (!authData.user) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'REGISTRATION_FAILED',
            message: 'Failed to create user',
          },
        });
      }

      // Create tenant and link user
      const tenant = await createTenant(
        body.salonName,
        authData.user.id,
        body.email,
        new Date().toISOString()
      );

      return {
        success: true,
        data: {
          message: 'Rejestracja zakończona! Sprawdź swoją skrzynkę email i kliknij link weryfikacyjny.',
          user: {
            id: authData.user.id,
            email: authData.user.email,
          },
          tenant: {
            id: tenant.id,
            name: tenant.name,
          },
        },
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

  // Login
  fastify.post('/login', async (request, reply) => {
    try {
      const body = loginSchema.parse(request.body);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      });

      if (error || !data.session) {
        return reply.status(401).send({
          success: false,
          error: {
            code: 'LOGIN_FAILED',
            message: error?.message || 'Invalid credentials',
          },
        });
      }

      // Get user's tenant
      const { data: userData } = await supabaseAdmin
        .from('users')
        .select('tenant_id, tenant:tenants(*)')
        .eq('id', data.user.id)
        .single();

      return {
        success: true,
        data: {
          user: {
            id: data.user.id,
            email: data.user.email,
          },
          tenant: userData?.tenant,
          session: {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_at: data.session.expires_at,
          },
        },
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

  // Refresh token
  fastify.post('/refresh', async (request, reply) => {
    const refreshToken = (request.body as { refresh_token?: string })?.refresh_token;

    if (!refreshToken) {
      return reply.status(400).send({
        success: false,
        error: { code: 'MISSING_TOKEN', message: 'Refresh token required' },
      });
    }

    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.session) {
      return reply.status(401).send({
        success: false,
        error: { code: 'REFRESH_FAILED', message: error?.message || 'Invalid refresh token' },
      });
    }

    return {
      success: true,
      data: {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
        },
      },
    };
  });

  // Logout
  fastify.post('/logout', async (request, _reply) => {
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.replace('Bearer ', '');
      await supabaseAdmin.auth.admin.signOut(token);
    }

    return { success: true };
  });

  // Request password reset
  fastify.post('/forgot-password', async (request, reply) => {
    const email = (request.body as { email?: string })?.email;

    if (!email) {
      return reply.status(400).send({
        success: false,
        error: { code: 'MISSING_EMAIL', message: 'Email required' },
      });
    }

    await supabase.auth.resetPasswordForEmail(email);

    // Always return success to prevent email enumeration
    return {
      success: true,
      data: { message: 'If an account exists, a password reset email has been sent.' },
    };
  });
};
