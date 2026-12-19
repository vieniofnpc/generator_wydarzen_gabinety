// =============================================================================
// API Client
// =============================================================================

import { createClient } from './supabase';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3001');

if (!API_URL && typeof window !== 'undefined') {
  console.error('NEXT_PUBLIC_API_URL is not set');
}

type RequestMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface ApiOptions {
  method?: RequestMethod;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
}

async function getAuthToken(): Promise<string | null> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

export async function api<T>(
  endpoint: string,
  options: ApiOptions = {}
): Promise<T> {
  const { method = 'GET', body, headers = {} } = options;

  const token = await getAuthToken();

  const response = await fetch(`${API_URL}/api/v1${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    ...(body && { body: JSON.stringify(body) }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || 'API request failed');
  }

  return data.data as T;
}

// Typed API methods
export const apiClient = {
  // Auth
  login: (email: string, password: string) =>
    api<{ user: any; tenant: any; session: any }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    }),

  register: (email: string, password: string, salonName: string, acceptTerms: boolean) =>
    api<{ user: any; tenant: any }>('/auth/register', {
      method: 'POST',
      body: { email, password, salonName, acceptTerms },
    }),

  // Waitlist (klientki czekajace na wolny termin)
  getWaitlist: (status?: string) =>
    api<{ entries: any[] }>(`/waitlist${status ? `?status=${status}` : ''}`),

  updateWaitlistEntry: (id: string, status: 'CONTACTED' | 'CANCELLED') =>
    api<{ id: string; status: string }>(`/waitlist/${id}`, { method: 'PATCH', body: { status } }),

  // Tenant
  getTenant: () =>
    api<{ tenant: any }>('/tenant'),

  updateTenant: (data: Record<string, unknown>) =>
    api<{ tenant: any }>('/tenant', { method: 'PATCH', body: data }),

  updateNotifications: (data: Record<string, boolean>) =>
    api<{ notifications: any }>('/tenant/notifications', { method: 'PATCH', body: data }),

  updateScheduling: (data: { generationHorizonWeeks?: number }) =>
    api<{ scheduling: any }>('/tenant/scheduling', { method: 'PATCH', body: data }),

  updateOnboarding: (status: 'completed' | 'skipped') =>
    api<{ onboarding: any }>('/tenant/onboarding', { method: 'PATCH', body: { status } }),

  updatePayments: (data: { enabled: boolean; iban: string; holderName: string }) =>
    api<{ payments: any }>('/tenant/payments', { method: 'PATCH', body: data }),

  connectFacebook: (accessToken: string, pageId: string) =>
    api<{ connected: boolean; page_id: string }>('/tenant/facebook/connect', {
      method: 'POST',
      body: { access_token: accessToken, page_id: pageId },
    }),

  disconnectFacebook: () =>
    api<{ disconnected: boolean }>('/tenant/facebook/disconnect', { method: 'POST' }),

  // Services
  getServices: (filter: 'active' | 'deleted' | 'all' = 'all') =>
    api<{ services: any[] }>(`/services?filter=${filter}`),

  getService: (id: string) =>
    api<{ service: any }>(`/services/${id}`),

  createService: (data: { name: string; duration_min: number; buffer_min?: number; prep_notes?: string | null; price?: number; show_price?: boolean }) =>
    api<{ service: any }>('/services', { method: 'POST', body: data }),

  updateService: (id: string, data: Record<string, unknown>) =>
    api<{ service: any }>(`/services/${id}`, { method: 'PATCH', body: data }),

  deleteService: (id: string) =>
    api<{ deleted: boolean }>(`/services/${id}`, { method: 'DELETE' }),

  restoreService: (id: string) =>
    api<{ service: any }>(`/services/${id}/restore`, { method: 'POST' }),

  permanentDeleteService: (id: string) =>
    api<{ permanentlyDeleted: boolean }>(`/services/${id}/permanent`, { method: 'DELETE' }),

  // Staff
  getStaff: (filter: 'active' | 'deleted' | 'all' = 'all', serviceId?: string) => {
    const searchParams = new URLSearchParams({ filter });
    if (serviceId) searchParams.set('service_id', serviceId);
    return api<{ staff: any[] }>(`/staff?${searchParams}`);
  },

  getStaffMember: (id: string) => api<{ staff: any }>(`/staff/${id}`),

  createStaff: (data: { name: string; service_ids?: string[] }) =>
    api<{ staff: any }>('/staff', { method: 'POST', body: data }),

  updateStaff: (id: string, data: Record<string, unknown>) =>
    api<{ staff: any }>(`/staff/${id}`, { method: 'PATCH', body: data }),

  deleteStaff: (id: string) =>
    api<{ deleted: boolean }>(`/staff/${id}`, { method: 'DELETE' }),

  restoreStaff: (id: string) =>
    api<{ staff: any }>(`/staff/${id}/restore`, { method: 'POST' }),

  permanentDeleteStaff: (id: string) =>
    api<{ permanentlyDeleted: boolean }>(`/staff/${id}/permanent`, { method: 'DELETE' }),

  getStaffServices: (id: string) =>
    api<{ service_ids: string[] }>(`/staff/${id}/services`),

  updateStaffServices: (id: string, serviceIds: string[]) =>
    api<{ service_ids: string[] }>(`/staff/${id}/services`, {
      method: 'PATCH',
      body: { service_ids: serviceIds },
    }),

  // Slots
  getSlots: (params?: { service_id?: string; staff_id?: string; date_from?: string; date_to?: string; status?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.service_id) searchParams.set('service_id', params.service_id);
    if (params?.staff_id) searchParams.set('staff_id', params.staff_id);
    if (params?.date_from) searchParams.set('date_from', params.date_from);
    if (params?.date_to) searchParams.set('date_to', params.date_to);
    if (params?.status) searchParams.set('status', params.status);
    return api<{ slots: any[] }>(`/slots?${searchParams}`);
  },

  createSlot: (data: { service_id: string; staff_id: string; start_time: string; end_time: string }) =>
    api<{ slot: any }>('/slots', { method: 'POST', body: data }),

  createSlotsBulk: (data: {
    service_id: string;
    staff_id: string;
    date: string;
    start_time: string;
    end_time: string;
    interval_min?: number;
  }) =>
    api<{ created: number; slots: any[] }>('/slots/bulk', { method: 'POST', body: data }),

  deleteSlot: (id: string) =>
    api<{ deleted: boolean }>(`/slots/${id}`, { method: 'DELETE' }),

  // Schedule templates (cykliczne szablony grafiku)
  getScheduleTemplates: (filter: 'active' | 'deleted' | 'all' = 'all', serviceId?: string, staffId?: string) => {
    const searchParams = new URLSearchParams({ filter });
    if (serviceId) searchParams.set('service_id', serviceId);
    if (staffId) searchParams.set('staff_id', staffId);
    return api<{ templates: any[] }>(`/schedule-templates?${searchParams}`);
  },

  createScheduleTemplate: (data: {
    service_id: string;
    staff_id: string;
    days_of_week: number[];
    start_time: string;
    end_time: string;
    interval_min?: number;
    horizon_weeks?: number | null;
    end_date?: string | null;
  }) =>
    api<{ template: any; templates: any[]; generated: number }>('/schedule-templates', { method: 'POST', body: data }),

  updateScheduleTemplate: (id: string, data: Record<string, unknown>) =>
    api<{ template: any; generated: number }>(`/schedule-templates/${id}`, { method: 'PATCH', body: data }),

  deleteScheduleTemplate: (id: string) =>
    api<{ deleted: boolean }>(`/schedule-templates/${id}`, { method: 'DELETE' }),

  restoreScheduleTemplate: (id: string) =>
    api<{ template: any }>(`/schedule-templates/${id}/restore`, { method: 'POST' }),

  permanentDeleteScheduleTemplate: (id: string) =>
    api<{ permanentlyDeleted: boolean }>(`/schedule-templates/${id}/permanent`, { method: 'DELETE' }),

  // Schedule exceptions (wyjatki - urlopy, dni wolne)
  getScheduleExceptions: () =>
    api<{ exceptions: any[] }>('/schedule-exceptions'),

  createScheduleException: (data: { staff_id?: string | null; date_from: string; date_to: string; reason?: string }) =>
    api<{ exception: any }>('/schedule-exceptions', { method: 'POST', body: data }),

  deleteScheduleException: (id: string) =>
    api<{ deleted: boolean }>(`/schedule-exceptions/${id}`, { method: 'DELETE' }),

  // Bookings
  getBookings: (params?: { status?: string; date_from?: string; date_to?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.date_from) searchParams.set('date_from', params.date_from);
    if (params?.date_to) searchParams.set('date_to', params.date_to);
    return api<{ bookings: any[] }>(`/bookings?${searchParams}`);
  },

  getTodayBookings: () =>
    api<{ bookings: any[] }>('/bookings/today'),

  getBookingStats: () =>
    api<{ stats: any }>('/bookings/stats'),

  cancelBooking: (id: string, notifyCustomer = true, reason?: string) =>
    api<{ booking: any; customer_notified: boolean }>(`/bookings/${id}/cancel`, {
      method: 'POST',
      body: { notify_customer: notifyCustomer, reason },
    }),

  // Customer did not show up (only once the visit has started); DELETE reverts the mark
  markBookingNoShow: (id: string) =>
    api<{ booking: any }>(`/bookings/${id}/no-show`, { method: 'POST' }),

  revertBookingNoShow: (id: string) =>
    api<{ booking: any }>(`/bookings/${id}/no-show`, { method: 'DELETE' }),

  // Customer profile (notes, tags, visit history; salon panel only)
  getCustomers: (search?: string) =>
    api<{ customers: any[] }>(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`),

  getCustomerTagSuggestions: () => api<{ tags: string[] }>('/customers/tags'),

  getCustomerProfile: (id: string) =>
    api<{ customer: any; notes: any[]; tags: any[]; stats: any; bookings: any[] }>(`/customers/${id}`),

  addCustomerNote: (id: string, body: string) =>
    api<{ note: any }>(`/customers/${id}/notes`, { method: 'POST', body: { body } }),

  deleteCustomerNote: (id: string, noteId: string) =>
    api<{ deleted: boolean }>(`/customers/${id}/notes/${noteId}`, { method: 'DELETE' }),

  addCustomerTag: (id: string, name: string) =>
    api<{ tag: any }>(`/customers/${id}/tags`, { method: 'POST', body: { name } }),

  removeCustomerTag: (id: string, tagId: string) =>
    api<{ deleted: boolean }>(`/customers/${id}/tags/${tagId}`, { method: 'DELETE' }),

  deleteCustomer: (id: string) =>
    api<{ deleted: boolean }>(`/customers/${id}`, { method: 'DELETE' }),

  // Dashboard
  getDashboard: () =>
    api<{ stats: any; today_bookings: any[]; services_count: number }>('/dashboard'),

  getCalendar: (dateFrom?: string, dateTo?: string) => {
    const searchParams = new URLSearchParams();
    if (dateFrom) searchParams.set('date_from', dateFrom);
    if (dateTo) searchParams.set('date_to', dateTo);
    return api<{ events: any[] }>(`/dashboard/calendar?${searchParams}`);
  },

  // Posts (Facebook post generation)
  getPostTemplates: () =>
    api<{ templates: any[] }>('/posts/templates'),

  generatePost: (data: {
    template_id: string;
    service_id: string;
    date: string;
    slot_ids: string[];
  }) =>
    api<{ post: any }>('/posts/generate', { method: 'POST', body: data }),

  updatePostStatus: (id: string, status: 'draft' | 'copied') =>
    api<{ post: any }>(`/posts/${id}/status`, { method: 'PATCH', body: { status } }),

  getGeneratedPosts: (params?: { service_id?: string; date?: string; status?: 'draft' | 'copied' }) => {
    const searchParams = new URLSearchParams();
    if (params?.service_id) searchParams.set('service_id', params.service_id);
    if (params?.date) searchParams.set('date', params.date);
    if (params?.status) searchParams.set('status', params.status);
    return api<{ posts: any[] }>(`/posts?${searchParams}`);
  },
};
