// =============================================================================
// SlotBot Database Types
// Based on PRD Section 5 - Model danych
// =============================================================================

// -----------------------------------------------------------------------------
// Enums
// -----------------------------------------------------------------------------

export type SlotStatus = 'FREE' | 'LOCKED' | 'CONFIRMED';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export type CustomerState =
  | 'NEW'
  | 'WELCOME'
  | 'SELECT_SERVICE'
  | 'SELECT_SLOT'
  | 'CONFIRMATION'
  | 'BOOKED'
  | 'MANAGE_MENU'
  | 'CANCELLED';

export type ActivityAction =
  | 'BOOKING_CREATED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_CANCELLED_BY_SALON'
  | 'REMINDER_SENT'
  | 'CUSTOMER_CREATED'
  | 'SLOT_LOCKED'
  | 'SLOT_UNLOCKED';

export type NotificationType =
  | 'CONFIRMATION'
  | 'REMINDER_24H'
  | 'REMINDER_2H'
  | 'POST_VISIT';

// -----------------------------------------------------------------------------
// Tenant (Salon) Configuration
// -----------------------------------------------------------------------------

export interface TenantSettings {
  notifications: {
    confirmation: boolean;
    reminder24h: boolean;
    reminder2h: boolean;
    postVisit: boolean;
  };
  copy: {
    welcomeMessage: string;
    confirmationMessage: string;
    reminderMessage: string;
    cancellationMessage: string;
  };
  display: {
    showPrices: boolean;
    maxActiveBookings: number; // Default: 3
    bookingHorizonDays: number; // Default: 30
  };
}

// -----------------------------------------------------------------------------
// Database Tables
// -----------------------------------------------------------------------------

// Table: tenants
export interface Tenant {
  id: string; // UUID
  name: string;
  fb_page_id: string | null;
  fb_access_token: string | null; // Encrypted
  address: string | null;
  google_maps_link: string | null;
  timezone: string; // Default: 'Europe/Warsaw'
  settings: TenantSettings;
  created_at: string; // ISO timestamp
  is_test_mode: boolean;
}

// Table: users (właścicielki)
export interface User {
  id: string; // UUID (Supabase Auth)
  tenant_id: string; // FK → tenants
  email: string;
  created_at: string;
}

// Table: customers (klientki)
export interface Customer {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  psid: string; // Messenger PSID
  first_name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
}

// Table: services (zabiegi)
export interface Service {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  name: string;
  duration_min: number;
  price: number | null; // decimal
  show_price: boolean;
  active: boolean;
  deleted_at: string | null; // ISO timestamp - null means not permanently deleted
  created_at: string;
}

// Table: slots (terminy)
export interface Slot {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  service_id: string; // FK → services
  start_time: string; // ISO timestamp
  end_time: string; // ISO timestamp
  status: SlotStatus;
  locked_by_psid: string | null;
  lock_expires_at: string | null;
  created_at: string;
}

// Table: bookings (rezerwacje)
export interface Booking {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  customer_id: string; // FK → customers
  slot_id: string; // FK → slots
  status: BookingStatus;
  created_at: string;
  cancelled_at: string | null;
}

// Table: customer_state (stan konwersacji)
export interface CustomerStateRecord {
  psid: string; // PK
  tenant_id: string; // FK → tenants
  state: CustomerState;
  selected_service_id: string | null;
  selected_slot_id: string | null;
  updated_at: string;
}

// Table: activity_log (historia akcji)
export interface ActivityLog {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  customer_id: string | null; // FK → customers
  action: ActivityAction;
  details: Record<string, unknown>;
  created_at: string;
}

// -----------------------------------------------------------------------------
// Extended Types (with relations)
// -----------------------------------------------------------------------------

export interface SlotWithService extends Slot {
  service: Service;
}

export interface BookingWithDetails extends Booking {
  customer: Customer;
  slot: SlotWithService;
}

export interface TenantWithUser extends Tenant {
  user: User;
}

// -----------------------------------------------------------------------------
// Input Types (for creating/updating)
// -----------------------------------------------------------------------------

export interface CreateTenantInput {
  name: string;
  address?: string;
  google_maps_link?: string;
}

export interface UpdateTenantInput {
  name?: string;
  address?: string;
  google_maps_link?: string;
  settings?: Partial<TenantSettings>;
  is_test_mode?: boolean;
}

export interface CreateServiceInput {
  name: string;
  duration_min: number;
  price?: number;
  show_price?: boolean;
}

export interface UpdateServiceInput {
  name?: string;
  duration_min?: number;
  price?: number;
  show_price?: boolean;
  active?: boolean;
}

export interface CreateSlotInput {
  service_id: string;
  start_time: string;
  end_time: string;
}

export interface BulkCreateSlotsInput {
  service_id: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  interval_min: number; // np. 30
}

export interface CreateBookingInput {
  customer_id: string;
  slot_id: string;
}

export interface CreateCustomerInput {
  psid: string;
  first_name: string;
  phone?: string;
  email?: string;
}
