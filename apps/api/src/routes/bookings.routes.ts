// =============================================================================
// Bookings Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import {
  getBookings,
  getTodayBookings,
  getBooking,
  cancelBookingBySalon,
  getBookingStats,
} from '../services/booking.service.js';
import { getTenant } from '../services/tenant.service.js';
import { sendSalonCancellation } from '../services/bot-messenger.service.js';

const cancelBookingSchema = z.object({
  notify_customer: z.boolean().optional().default(true),
  reason: z.string().max(500).optional(),
});

export const bookingsRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get all bookings with filters
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as {
      status?: 'CONFIRMED' | 'CANCELLED';
      date_from?: string;
      date_to?: string;
      customer_id?: string;
    };

    const bookings = await getBookings(tenantId, {
      status: query.status,
      dateFrom: query.date_from,
      dateTo: query.date_to,
      customerId: query.customer_id,
    });

    return {
      success: true,
      data: { bookings },
    };
  });

  // Get today's bookings
  fastify.get('/today', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const bookings = await getTodayBookings(tenantId);

    return {
      success: true,
      data: { bookings },
    };
  });

  // Get booking statistics
  fastify.get('/stats', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const stats = await getBookingStats(tenantId);

    return {
      success: true,
      data: { stats },
    };
  });

  // Get single booking
  fastify.get('/:id', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    const booking = await getBooking(tenantId, id);

    if (!booking) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Booking not found' },
      });
    }

    return {
      success: true,
      data: { booking },
    };
  });

  // Cancel booking (by salon)
  fastify.post('/:id/cancel', async (request, reply) => {
    try {
      const tenantId = getTenantId(request);
      const { id } = request.params as { id: string };
      const body = cancelBookingSchema.parse(request.body);

      // Get booking details before cancelling
      const bookingDetails = await getBooking(tenantId, id);
      if (!bookingDetails) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Booking not found' },
        });
      }

      // Cancel the booking
      const { booking, customer } = await cancelBookingBySalon(tenantId, id, body.reason);

      // Notify customer if requested
      let customerNotified = false;
      if (body.notify_customer) {
        const tenant = await getTenant(tenantId);
        if (tenant?.fb_access_token && customer.psid) {
          try {
            await sendSalonCancellation(
              tenant.fb_access_token,
              customer.psid,
              bookingDetails,
              tenant,
              body.reason
            );
            customerNotified = true;
          } catch (notifyError) {
            console.error('Failed to notify customer:', notifyError);
            // Don't fail the request if notification fails
          }
        }
      }

      return {
        success: true,
        data: {
          booking,
          customer_notified: customerNotified,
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
      if (error instanceof Error && error.message === 'Booking is already cancelled') {
        return reply.status(400).send({
          success: false,
          error: { code: 'ALREADY_CANCELLED', message: 'Rezerwacja jest już odwołana' },
        });
      }
      throw error;
    }
  });
};
