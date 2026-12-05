// =============================================================================
// Dashboard Routes
// =============================================================================

import type { FastifyPluginAsync } from 'fastify';
import { requireAuth, getTenantId } from '../middleware/auth.js';
import { getTodayBookings, getBookingStats } from '../services/booking.service.js';
import { getSlots } from '../services/slot.service.js';
import { getServices } from '../services/service.service.js';
import {
  formatSlotForMessenger,
  getZonedDateParts,
  getZonedDateString,
  addDaysToDateString,
  createDateTime,
} from '@slotbot/shared';

export const dashboardRoutes: FastifyPluginAsync = async (fastify) => {
  // All routes require authentication
  fastify.addHook('preHandler', requireAuth);

  // Get dashboard data
  fastify.get('/', async (request, _reply) => {
    const tenantId = getTenantId(request);

    // Get all dashboard data in parallel
    const [todayBookings, stats, services] = await Promise.all([
      getTodayBookings(tenantId),
      getBookingStats(tenantId),
      getServices(tenantId, 'active'),
    ]);

    // Format today's bookings for display
    const formattedTodayBookings = todayBookings.map((booking) => ({
      id: booking.id,
      time: formatSlotForMessenger(booking.slot.start_time),
      start_time: booking.slot.start_time,
      service_name: booking.slot.service.name,
      staff_name: booking.slot.staff?.name ?? null,
      customer_name: booking.customer.first_name,
      status: booking.status,
    }));

    // Sort by start time
    formattedTodayBookings.sort((a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    );

    return {
      success: true,
      data: {
        stats,
        today_bookings: formattedTodayBookings,
        services_count: services.length,
      },
    };
  });

  // Get calendar data (for week/month view)
  fastify.get('/calendar', async (request, _reply) => {
    const tenantId = getTenantId(request);
    const query = request.query as {
      date_from?: string;
      date_to?: string;
    };

    // Default to current week if not specified
    // Week boundaries in Warsaw time (the server itself runs in UTC)
    const todayParts = getZonedDateParts(new Date());
    const weekStartStr = addDaysToDateString(getZonedDateString(), -todayParts.weekday);
    const startOfWeek = createDateTime(weekStartStr, '00:00');
    const endOfWeek = createDateTime(addDaysToDateString(weekStartStr, 7), '00:00');

    const dateFrom = query.date_from || startOfWeek.toISOString();
    const dateTo = query.date_to || endOfWeek.toISOString();

    const slots = await getSlots(tenantId, {
      dateFrom,
      dateTo,
      includeService: true,
    });

    // Format for calendar
    const calendarEvents = slots.map((slot) => ({
      id: slot.id,
      title: slot.service.name,
      start: slot.start_time,
      end: slot.end_time,
      status: slot.status,
      service_id: slot.service_id,
      staff_id: slot.staff_id,
      staff_name: slot.staff?.name ?? null,
      backgroundColor: slot.status === 'CONFIRMED'
        ? '#10b981' // Green for confirmed
        : slot.status === 'LOCKED'
        ? '#f59e0b' // Amber for locked
        : '#6b7280', // Gray for free
    }));

    return {
      success: true,
      data: { events: calendarEvents },
    };
  });
};
