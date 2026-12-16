// =============================================================================
// API Types - Request/Response schemas
// =============================================================================

import type {
  Tenant,
  Service,
  Slot,
  Customer,
  Staff,
  BookingWithDetails,
  SlotWithService,
  CreateServiceInput,
  UpdateServiceInput,
  CreateSlotInput,
  BulkCreateSlotsInput,
  CreateStaffInput,
  UpdateStaffInput,
  UpdateTenantInput,
} from './database.js';

// -----------------------------------------------------------------------------
// Generic API Response
// -----------------------------------------------------------------------------

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

// -----------------------------------------------------------------------------
// Auth Types
// -----------------------------------------------------------------------------

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  salonName: string;
  acceptTerms: boolean;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
  };
  tenant: Tenant;
  session: {
    access_token: string;
    refresh_token: string;
    expires_at: number;
  };
}

// -----------------------------------------------------------------------------
// Tenant Endpoints
// -----------------------------------------------------------------------------

export interface GetTenantResponse {
  tenant: Tenant;
}

export interface UpdateTenantRequest extends UpdateTenantInput {}

// -----------------------------------------------------------------------------
// Services Endpoints
// -----------------------------------------------------------------------------

export interface GetServicesResponse {
  services: Service[];
}

export interface CreateServiceRequest extends CreateServiceInput {}

export interface UpdateServiceRequest extends UpdateServiceInput {}

// -----------------------------------------------------------------------------
// Slots Endpoints
// -----------------------------------------------------------------------------

export interface GetSlotsQuery {
  service_id?: string;
  staff_id?: string;
  date_from?: string;
  date_to?: string;
  status?: 'FREE' | 'LOCKED' | 'CONFIRMED';
}

export interface GetSlotsResponse {
  slots: SlotWithService[];
}

export interface CreateSlotRequest extends CreateSlotInput {}

export interface BulkCreateSlotsRequest extends BulkCreateSlotsInput {}

export interface BulkCreateSlotsResponse {
  created: number;
  slots: Slot[];
}

// -----------------------------------------------------------------------------
// Staff Endpoints
// -----------------------------------------------------------------------------

export interface GetStaffResponse {
  staff: Staff[];
}

export interface CreateStaffRequest extends CreateStaffInput {}

export interface UpdateStaffRequest extends UpdateStaffInput {}

export interface GetStaffServicesResponse {
  service_ids: string[];
}

export interface UpdateStaffServicesRequest {
  service_ids: string[];
}

// -----------------------------------------------------------------------------
// Bookings Endpoints
// -----------------------------------------------------------------------------

export interface GetBookingsQuery {
  status?: 'CONFIRMED' | 'CANCELLED';
  date_from?: string;
  date_to?: string;
  customer_id?: string;
}

export interface GetBookingsResponse {
  bookings: BookingWithDetails[];
}

export interface CancelBookingRequest {
  notify_customer?: boolean;
  reason?: string;
}

// -----------------------------------------------------------------------------
// Customers Endpoints
// -----------------------------------------------------------------------------

export interface GetCustomersResponse {
  customers: Customer[];
}

// -----------------------------------------------------------------------------
// Dashboard/Stats Endpoints
// -----------------------------------------------------------------------------

export interface DashboardStats {
  today: {
    bookings: number;
    completed: number;
    cancelled: number;
  };
  week: {
    bookings: number;
    completed: number;
    cancelled: number;
  };
  month: {
    bookings: number;
    completed: number;
    cancelled: number;
  };
}

export interface TodayBooking {
  id: string;
  time: string;
  service_name: string;
  staff_name: string | null;
  customer_name: string;
  status: 'CONFIRMED' | 'CANCELLED';
}

export interface GetDashboardResponse {
  stats: DashboardStats;
  today_bookings: TodayBooking[];
}

// -----------------------------------------------------------------------------
// Facebook Integration Endpoints
// -----------------------------------------------------------------------------

export interface FacebookConnectRequest {
  access_token: string;
  page_id: string;
}

export interface FacebookConnectResponse {
  connected: boolean;
  page_name: string;
}

export interface FacebookDisconnectResponse {
  disconnected: boolean;
}

// -----------------------------------------------------------------------------
// Calendar Endpoints (for Add to Calendar feature)
// -----------------------------------------------------------------------------

export interface CalendarEventParams {
  title: string;
  description: string;
  location: string;
  start_time: string;
  end_time: string;
}

export interface CalendarLinksResponse {
  google: string;
  apple: string; // .ics file URL
}

// -----------------------------------------------------------------------------
// Customer profile (salon panel only)
// -----------------------------------------------------------------------------

/** Visit counters derived from booking statuses */
export interface CustomerVisitStats {
  /** COMPLETED: visit took place */
  completed: number;
  /** NO_SHOW: customer did not come */
  no_shows: number;
  /** CANCELLED */
  cancelled: number;
  /** CONFIRMED: still ahead (or not yet marked completed by the cron) */
  upcoming: number;
}

export interface CustomerListItem {
  id: string;
  first_name: string;
  phone: string | null;
  created_at: string;
  tags: string[];
  stats: CustomerVisitStats;
  /** ISO start of the latest visit that was held (completed/no-show/confirmed), or null */
  last_visit_at: string | null;
}

export interface CreateCustomerNoteRequest {
  body: string;
}

export interface AddCustomerTagRequest {
  name: string;
}
