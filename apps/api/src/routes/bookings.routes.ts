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
  markBookingNoShow,
  revertBookingNoShow,
} from '../services/booking.service.js';
import type { BookingStatus } from '@slotbot/shared';
import { getTenant } from '../services/tenant.service.js';
import { sendSalonCancellation } from '../services/bot-messenger.service.js';

const BOOKING_STATUSES: BookingStatus[] = ['CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];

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
      status?: string; // one status or a comma-separated list, e.g. CONFIRMED,COMPLETED
      date_from?: string;
      date_to?: string;
      customer_id?: string;
    };

    const statuses = (query.status ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is BookingStatus => BOOKING_STATUSES.includes(s as BookingStatus));

    const bookings = await getBookings(tenantId, {
      status: statuses.length > 0 ? statuses : undefined,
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
      if (error instanceof Error && error.message === 'Booking cannot be cancelled') {
        return reply.status(400).send({
          success: false,
          error: { code: 'NOT_CANCELLABLE', message: 'Wizyta już się odbyła, nie można jej odwołać' },
        });
      }
      throw error;
    }
  });

  // Mark a booking as "customer did not show up"
  fastify.post('/:id/no-show', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    try {
      const booking = await markBookingNoShow(tenantId, id);
      return { success: true, data: { booking } };
    } catch (error) {
      return sendNoShowError(reply, error);
    }
  });

  // Revert a mistaken no-show mark (back to a completed visit)
  fastify.delete('/:id/no-show', async (request, reply) => {
    const tenantId = getTenantId(request);
    const { id } = request.params as { id: string };

    try {
      const booking = await revertBookingNoShow(tenantId, id);
      return { success: true, data: { booking } };
    } catch (error) {
      return sendNoShowError(reply, error);
    }
  });
};

const NO_SHOW_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  'Booking not found': { status: 404, code: 'NOT_FOUND', message: 'Nie znaleziono rezerwacji' },
  'Visit has not started yet': {
    status: 400,
    code: 'VISIT_NOT_STARTED',
    message: 'Wizyta jeszcze się nie rozpoczęła, nie można oznaczyć nieobecności',
  },
  'Booking is already marked as no-show': {
    status: 400,
    code: 'ALREADY_NO_SHOW',
    message: 'Nieobecność jest już oznaczona',
  },
  'Booking cannot be marked as no-show': {
    status: 400,
    code: 'INVALID_STATUS',
    message: 'Tej rezerwacji nie można oznaczyć jako nieobecność (np. jest odwołana)',
  },
  'Booking is not marked as no-show': {
    status: 400,
    code: 'NOT_NO_SHOW',
    message: 'Ta rezerwacja nie jest oznaczona jako nieobecność',
  },
};

function sendNoShowError(
  reply: { status: (code: number) => { send: (body: unknown) => unknown } },
  error: unknown
) {
  const mapped = error instanceof Error ? NO_SHOW_ERRORS[error.message] : undefined;
  if (mapped) {
    return reply.status(mapped.status).send({
      success: false,
      error: { code: mapped.code, message: mapped.message },
    });
  }
  throw error;
}
