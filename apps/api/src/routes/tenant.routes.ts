// =============================================================================
// Tenant Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { isValidPolishPhone } from '@slotbot/shared';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getTenant,
  updateTenant,
  connectFacebookPage,
  disconnectFacebookPage,
  updateNotificationSettings,
  updateSchedulingSettings,
  updatePaymentSettings,
  updateOnboardingStatus,
} from '../services/tenant.service.js';
import { isPaymoveConfigured, isValidPolishIban } from '../lib/paymove.js';
import {
  exchangeToken,
  getPageAccessToken,
  setupMessengerProfile,
  subscribePageToWebhook,
} from '../lib/facebook.js';

const updateTenantSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().max(500).optional(),
  // Salon contact phone shown by the bot when there are no free slots. Empty string clears it.
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || isValidPolishPhone(v), {
      message: 'Nieprawidłowy numer telefonu',
    })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  google_maps_link: z.string().url().optional(),
  is_test_mode: z.boolean().optional(),
});

const updateNotificationsSchema = z.object({
  confirmation: z.boolean().optional(),
  reminder24h: z.boolean().optional(),
  reminder2h: z.boolean().optional(),
  postVisit: z.boolean().optional(),
});

const updateSchedulingSchema = z.object({
  generationHorizonWeeks: z.number().int().min(1).max(26).optional(),
});

// Optional online payments. IBAN is normalised (spaces removed, upper case); enabling
// requires a valid Polish IBAN and an account holder, and Paymove configured on the server.
const updatePaymentsSchema = z
  .object({
    enabled: z.boolean(),
    iban: z
      .string()
      .transform((v) => v.replace(/\s+/g, '').toUpperCase())
      .default(''),
    holderName: z.string().trim().max(140).default(''),
  })
  .superRefine((v, ctx) => {
    if (v.iban !== '' && !isValidPolishIban(v.iban)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['iban'],
        message: 'Nieprawidłowy numer konta (IBAN: PL + 26 cyfr)',
      });
    }
    if (!v.enabled) return;
    if (v.iban === '') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['iban'], message: 'Podaj numer konta' });
    }
    if (v.holderName === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['holderName'],
        message: 'Podaj nazwę właściciela konta',
      });
    }
    if (!isPaymoveConfigured()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['enabled'],
        message: 'Płatności online są chwilowo niedostępne',
      });
    }
  });

const updateOnboardingSchema = z.object({
  status: z.enum(['completed', 'skipped']),
});

const facebookConnectSchema = z.object({
  access_token: z.string().min(1),
  page_id: z.string().min(1),
});

export const tenantRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get current tenant
  fastify.get('/', async (request, reply) => {
    const tenantId = getTenantId(request);
    const tenant = await getTenant(tenantId);

    if (!tenant) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Tenant not found' },
      });
    }

    // Remove sensitive data
    const { fb_access_token, ...safeTenant } = tenant;

    return {
      success: true,
      data: {
        tenant: {
          ...safeTenant,
          fb_connected: !!tenant.fb_page_id,
        },
      },
    };
  });

  // Update tenant
  fastify.patch('/', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = updateTenantSchema.parse(request.body);

      const updated = await updateTenant(tenantId, body);

      const { fb_access_token, ...safeTenant } = updated;

      return {
        success: true,
        data: { tenant: safeTenant },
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

  // Update notification settings
  fastify.patch('/notifications', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = updateNotificationsSchema.parse(request.body);

      await updateNotificationSettings(tenantId, body);

      const tenant = await getTenant(tenantId);

      return {
        success: true,
        data: { notifications: tenant?.settings.notifications },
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

  // Update online payment settings (salon IBAN + on/off switch)
  fastify.patch('/payments', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = updatePaymentsSchema.parse(request.body);

      await updatePaymentSettings(tenantId, body);

      const tenant = await getTenant(tenantId);

      return {
        success: true,
        data: { payments: tenant?.settings.payments },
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

  // Update scheduling settings (rolling horizon for auto-generated slots)
  fastify.patch('/scheduling', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = updateSchedulingSchema.parse(request.body);

      await updateSchedulingSettings(tenantId, body);

      const tenant = await getTenant(tenantId);

      return {
        success: true,
        data: { scheduling: tenant?.settings.scheduling },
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

  // Mark the onboarding wizard as completed or skipped
  fastify.patch('/onboarding', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = updateOnboardingSchema.parse(request.body);

      await updateOnboardingStatus(tenantId, body.status);

      const tenant = await getTenant(tenantId);

      return {
        success: true,
        data: { onboarding: tenant?.settings.onboarding },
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

  // Connect Facebook Page
  fastify.post('/facebook/connect', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const body = facebookConnectSchema.parse(request.body);

      // Exchange for long-lived token
      const longLivedToken = await exchangeToken(body.access_token);

      // Get page access token
      const pageAccessToken = await getPageAccessToken(
        longLivedToken.access_token,
        body.page_id
      );

      // Save to database
      await connectFacebookPage(tenantId, body.page_id, pageAccessToken);

      // Setup Messenger profile (Get Started button, menu)
      await setupMessengerProfile(pageAccessToken);

      // Subscribe page to webhook (required for Messenger events)
      await subscribePageToWebhook(body.page_id, pageAccessToken);

      return {
        success: true,
        data: {
          connected: true,
          page_id: body.page_id,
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

      console.error('Facebook connect error:', error);
      return reply.status(400).send({
        success: false,
        error: {
          code: 'FACEBOOK_CONNECT_FAILED',
          message: error instanceof Error ? error.message : 'Failed to connect Facebook',
        },
      });
    }
  });

  // Disconnect Facebook Page
  fastify.post('/facebook/disconnect', async (request, _reply) => {
    const tenantId = getTenantId(request);

    await disconnectFacebookPage(tenantId);

    return {
      success: true,
      data: { disconnected: true },
    };
  });
};
