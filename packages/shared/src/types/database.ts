// =============================================================================
// SlotBot Database Types
// Based on PRD Section 5 - Model danych
// =============================================================================

// -----------------------------------------------------------------------------
// Enums
// -----------------------------------------------------------------------------

export type SlotStatus = 'FREE' | 'LOCKED' | 'CONFIRMED';

// CONFIRMED -> COMPLETED is set automatically by the cron once the slot has ended;
// NO_SHOW is marked manually by the salon (customer did not show up)
export type BookingStatus = 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';

// Platnosc online (Paymove) jest opcjonalna i niezalezna od statusu rezerwacji
export type PaymentStatus = 'NONE' | 'PENDING' | 'PAID' | 'FAILED';

export type CustomerState =
  | 'NEW'
  | 'WELCOME'
  | 'SELECT_SERVICE'
  | 'SELECT_STAFF'
  | 'SELECT_SLOT'
  | 'CONFIRMATION'
  | 'BOOKED'
  | 'MANAGE_MENU'
  | 'CANCELLED';

export type ActivityAction =
  | 'BOOKING_CREATED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_CANCELLED_BY_SALON'
  | 'BOOKING_NO_SHOW'
  | 'BOOKING_NO_SHOW_REVERTED'
  | 'BOOKING_RESCHEDULED'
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
  scheduling: {
    generationHorizonWeeks: number; // Default: 8 - jak daleko w przod auto-generowac sloty z cyklicznych szablonow
  };
  // Opcjonalna platnosc online przed wizyta (Paymove). Brak sekcji = wylaczona.
  payments?: {
    enabled: boolean; // wlaczenie wymaga poprawnego IBAN
    iban: string; // PL + 26 cyfr, bez spacji
    holderName: string;
  };
  // Wizard onboardingowy. Brak sekcji = salon jeszcze nie ukonczyl ani nie pominal wizarda.
  onboarding?: {
    completedAt?: string; // ISO
    skippedAt?: string; // ISO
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
  phone: string | null; // telefon kontaktowy salonu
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
  terms_accepted_at: string | null; // ISO timestamp - akceptacja Regulaminu i Polityki Prywatności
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
  last_message_at: string; // ISO timestamp - ostatnia wiadomosc klientki (okno 24h)
  created_at: string;
}

// Table: services (zabiegi)
export interface Service {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  name: string;
  duration_min: number;
  buffer_min: number; // przerwa po zabiegu (min) - pracownica nie przyjmie w tym czasie kolejnej wizyty
  prep_notes: string | null; // informacje dla klientki przed zabiegiem (potwierdzenie + przypomnienie 24h)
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
  staff_id: string | null; // FK → staff; null = brak przypisania (sprzed funkcji wielu pracowników)
  start_time: string; // ISO timestamp
  end_time: string; // ISO timestamp
  status: SlotStatus;
  locked_by_psid: string | null;
  lock_expires_at: string | null;
  created_at: string;
}

// Table: staff (pracownicy salonu)
export interface Staff {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  name: string;
  active: boolean;
  deleted_at: string | null; // ISO timestamp - null means not permanently deleted
  created_at: string;
}

// Table: staff_services (przypisanie pracownika do zabiegów, które może wykonywać)
export interface StaffService {
  staff_id: string; // FK → staff
  service_id: string; // FK → services
  created_at: string;
}

// Table: schedule_templates (cykliczne szablony grafiku - godziny pracy tygodniowo)
export interface ScheduleTemplate {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  service_id: string; // FK → services
  staff_id: string; // FK → staff
  day_of_week: number; // 0=niedziela..6=sobota (JS Date.getDay())
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  interval_min: number | null; // null = domyslnie duration_min uslugi
  horizon_weeks: number | null; // null = domyslnie z ustawien salonu (generationHorizonWeeks)
  end_date: string | null; // YYYY-MM-DD - ostatni dzien generowania (wlacznie); null = bez konca
  active: boolean;
  deleted_at: string | null; // ISO timestamp - null means not permanently deleted
  created_at: string;
}

// Table: schedule_exceptions (wyjatki od szablonu - urlop, dzien wolny)
export interface ScheduleException {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  staff_id: string | null; // FK → staff; null = dotyczy calego salonu
  date_from: string; // YYYY-MM-DD
  date_to: string; // YYYY-MM-DD
  reason: string | null;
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
  payment_status: PaymentStatus;
  payment_amount_grosze: number | null;
  payment_hash: string | null; // 10-znakowy hash z redirectUrl Paymove (do sprawdzania statusu)
  payment_started_at: string | null;
  payment_paid_at: string | null;
}

// Table: customer_state (stan konwersacji)
export interface CustomerStateRecord {
  psid: string; // PK
  tenant_id: string; // FK → tenants
  state: CustomerState;
  selected_service_id: string | null;
  selected_staff_id: string | null;
  selected_slot_id: string | null;
  reschedule_booking_id?: string | null; // booking being moved ("Zmień termin")
  slot_offset?: number; // pagination offset for slot list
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

// Customer profile (notes and tags are visible to the salon only)
export interface CustomerNote {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  customer_id: string; // FK → customers
  body: string;
  created_at: string;
}

export interface CustomerTag {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  customer_id: string; // FK → customers
  name: string;
  created_at: string;
}

// -----------------------------------------------------------------------------
// Extended Types (with relations)
// -----------------------------------------------------------------------------

export interface SlotWithService extends Slot {
  service: Service;
  staff?: Staff | null;
  /** FREE slot that collides with another booking of the same staff member (incl. break); set by the slots API */
  blocked?: boolean;
}

export interface BookingWithDetails extends Booking {
  customer: Customer;
  slot: SlotWithService;
  /** How many times this customer did not show up (NO_SHOW); set by the bookings list API */
  customer_no_shows?: number;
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
  phone?: string | null;
  google_maps_link?: string;
  settings?: Partial<TenantSettings>;
  is_test_mode?: boolean;
}

export interface CreateServiceInput {
  name: string;
  duration_min: number;
  buffer_min?: number;
  prep_notes?: string | null;
  price?: number;
  show_price?: boolean;
}

export interface UpdateServiceInput {
  name?: string;
  duration_min?: number;
  buffer_min?: number;
  prep_notes?: string | null;
  price?: number | null;
  show_price?: boolean;
  active?: boolean;
}

export interface CreateSlotInput {
  service_id: string;
  staff_id: string;
  start_time: string;
  end_time: string;
}

export interface BulkCreateSlotsInput {
  service_id: string;
  staff_id: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  interval_min?: number; // np. 30; defaults to the service's duration_min
}

export interface CreateStaffInput {
  name: string;
  service_ids?: string[]; // zabiegi przypisane od razu przy tworzeniu
}

export interface UpdateStaffInput {
  name?: string;
  active?: boolean;
}

export interface CreateScheduleTemplateInput {
  service_id: string;
  staff_id: string;
  day_of_week: number; // 0-6
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  interval_min?: number;
  horizon_weeks?: number | null;
  end_date?: string | null;
}

export interface UpdateScheduleTemplateInput {
  service_id?: string;
  staff_id?: string;
  day_of_week?: number;
  start_time?: string;
  end_time?: string;
  interval_min?: number | null;
  horizon_weeks?: number | null;
  end_date?: string | null;
  active?: boolean;
}

export interface CreateScheduleExceptionInput {
  staff_id?: string | null; // brak/null = caly salon
  date_from: string; // YYYY-MM-DD
  date_to: string; // YYYY-MM-DD
  reason?: string;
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

// -----------------------------------------------------------------------------
// Post Templates & Generated Posts
// -----------------------------------------------------------------------------

export type PostStyle = 'neutral' | 'sales' | 'short';
export type PostStatus = 'draft' | 'copied';
export type PostChannel = 'facebook';

// Structure for template rendering
export interface PostTemplateStructure {
  header: string;
  date_line: string;
  slots_block:
    | {
        type: 'list';
        prefix: string;
        item: string;
        max_items: number;
        overflow: string;
      }
    | {
        type: 'inline';
        prefix: string;
        separator?: string;
        overflow: string;
      };
  cta: string;
  emotion_line?: string; // Optional emotional line for sales style
}

// Rules for post generation
export interface PostTemplateRules {
  max_slots: number;
  group_by: 'day';
  date_format: 'long_pl' | 'short_pl';
  sort: 'asc' | 'desc';
}

// Table: post_templates
export interface PostTemplate {
  id: string; // UUID
  code: string; // e.g., FB_NEUTRAL_V1
  channel: PostChannel;
  style: PostStyle;
  name: string; // Display name, e.g., "Neutralny / Informacyjny"
  language: string; // e.g., 'pl'
  version: number;
  structure_json: PostTemplateStructure;
  rules_json: PostTemplateRules;
  is_active: boolean;
  created_at: string;
}

// Table: generated_posts
export interface GeneratedPost {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  template_id: string; // FK → post_templates
  service_id: string; // FK → services
  date: string; // Date for which post was generated (YYYY-MM-DD)
  content: string; // Generated post content
  status: PostStatus;
  slot_ids: string[]; // Array of slot IDs included in the post
  metadata: {
    service_name: string;
    slots_count: number;
    generated_at: string;
  };
  created_at: string;
  copied_at: string | null;
}

// Input types
export interface GeneratePostInput {
  template_id: string;
  service_id: string;
  date: string; // YYYY-MM-DD
  slot_ids: string[];
}

// Table: waitlist_entries (zapisy na powiadomienie o wolnym terminie)
export type WaitlistStatus = 'WAITING' | 'NOTIFIED' | 'EXPIRED' | 'CANCELLED' | 'CONTACTED';

export interface WaitlistEntry {
  id: string; // UUID
  tenant_id: string; // FK → tenants
  customer_id: string; // FK → customers
  psid: string;
  service_id: string | null; // NULL = dowolny zabieg
  staff_id: string | null; // NULL = bez preferencji
  status: WaitlistStatus;
  window_warning_sent_at: string | null;
  notified_at: string | null;
  closed_at: string | null;
  created_at: string;
}

export interface WaitlistEntryWithDetails extends WaitlistEntry {
  customer: { first_name: string; phone: string | null; last_message_at: string };
  service: { name: string } | null;
  staff: { name: string } | null;
  window_expires_at: string; // last_message_at + 24h
}
