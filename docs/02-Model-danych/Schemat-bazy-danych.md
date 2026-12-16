---
tags: [baza-danych, model-danych, supabase]
---

# Schemat bazy danych

Baza danych: **Supabase (PostgreSQL)**. Migracje: `supabase/migrations/`. Typy TS odzwierciedlające schemat: `packages/shared/src/types/database.ts`.

Zobacz też: [[Bezpieczenstwo-danych-RLS]], [[Warstwa-serwisow-i-middleware]]

## Diagram relacji (uproszczony)

```
tenants (salony) ──┬──< users (właścicielki, 1:1 w MVP)
                    ├──< customers (klientki) ──┬──< customer_notes (notatki salonu)
                    │                            └──< customer_tags (tagi salonu)
                    ├──< staff (pracownicy) ──< staff_services >── services
                    ├──< services (zabiegi) ──< slots (terminy) ──< bookings (rezerwacje) >── customers
                    │                              ▲
                    │                              └── staff (przypisanie pracownika do slotu, nullable)
                    ├──< customer_state (stan rozmowy bota, PK: tenant_id+psid) ── staff (wybrany pracownik, nullable)
                    ├──< activity_log (historia akcji)
                    ├──< generated_posts (wygenerowane posty FB) >── post_templates (szablony, globalne)
                    ├──< schedule_templates (cykliczne szablony grafiku) >── services, staff
                    └──< schedule_exceptions (urlopy/dni wolne) ── staff (nullable = caly salon)
```

> **Multi-pracownik (migracje 005/006, 2026-07-20):** dodano opcjonalną koncepcję pracownika salonu. Slot może (ale nie musi) być przypisany do konkretnego `staff`; klientka wybiera pracownicę w Messengerze tylko gdy usługę wykonuje więcej niż jedna osoba (patrz [[Maszyna-stanow-i-przeplyw-rezerwacji]]). Pełna kompatybilność wsteczna — salony bez skonfigurowanych pracowników działają jak dotychczas.

> **Cykliczne szablony grafiku (migracja 007, 2026-08-03):** dodano `schedule_templates` (cykliczna reguła tygodniowa: usługa + pracownik + dzień tygodnia + godziny) i `schedule_exceptions` (wyjątki — urlop/dzień wolny, per pracownik lub cały salon). System auto-generuje sloty na rolling horizon (konfigurowalny w `tenants.settings.scheduling`, patrz niżej) reużywając logiki `slot.service.ts::createSlotsBulk`. Szczegóły: [[Warstwa-serwisow-i-middleware]].

> **Przerwa po zabiegu i zasięg szablonów (migracje 010–012, 2026-12-05):** `services.buffer_min` (przerwa po zabiegu, w minutach), `schedule_templates.horizon_weeks` (własny horyzont generowania szablonu) i `schedule_templates.end_date` (stały koniec generowania). Przerwa i kolizje terminów liczone są per pracownica — patrz [[Warstwa-serwisow-i-middleware]].

## Tabele

### `tenants` (salony)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `name` | VARCHAR(100) | Nazwa salonu |
| `fb_page_id` | VARCHAR(50), unique gdy not null | ID połączonej strony Facebook |
| `fb_access_token` | TEXT | Token strony FB, **szyfrowany AES-256-GCM** (patrz [[Bezpieczenstwo-danych-RLS]]) |
| `address` | VARCHAR(500) | Adres salonu |
| `google_maps_link` | VARCHAR(500) | Link do lokalizacji |
| `timezone` | VARCHAR(50), default `Europe/Warsaw` | |
| `phone` | VARCHAR(30), nullable | Telefon kontaktowy salonu, który bot podaje, gdy nie ma wolnych terminów (migracja 009; walidowany jako polski numer w `PATCH /tenant`) |
| `settings` | JSONB | Ustawienia powiadomień, treści wiadomości, wyświetlania, grafiku i płatności (patrz niżej) |
| `is_test_mode` | BOOLEAN | Tryb testowy salonu |
| `created_at` | TIMESTAMPTZ | |

Struktura `settings` (typ `TenantSettings`):
```jsonc
{
  "notifications": { "confirmation": true, "reminder24h": true, "reminder2h": false, "postVisit": false },
  "copy": { "welcomeMessage": "...", "confirmationMessage": "...", "reminderMessage": "...", "cancellationMessage": "..." },
  "display": { "showPrices": true, "maxActiveBookings": 3, "bookingHorizonDays": 30 },
  "scheduling": { "generationHorizonWeeks": 8 },
  "payments": { "enabled": false, "iban": "PL…", "holderName": "…" }   // opcjonalna sekcja
}
```

`scheduling.generationHorizonWeeks` — dodane w migracji 007 (backfill istniejących wierszy na `8`); jak daleko w przód CRON auto-generuje sloty z `schedule_templates` (patrz niżej). Edytowalne w panelu (`/settings`, `PATCH /tenant/scheduling`).

`payments` — opcjonalna płatność online przed wizytą (Paymove). Sekcja jest opcjonalna i nie ma backfillu: jej brak oznacza „wyłączone”. `iban` (`PL` + 26 cyfr, bez spacji) to konto salonu, na które trafiają jego wpłaty. Edytowalne w panelu (`/settings`, `PATCH /tenant/payments`). Patrz [[Platnosci-online-Paymove]].

### `users` (właścicielki)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | Zgodne z ID w Supabase Auth |
| `tenant_id` | UUID FK → tenants, UNIQUE | Jeden użytkownik na tenanta w MVP |
| `email` | VARCHAR(255) | |
| `terms_accepted_at` | TIMESTAMPTZ, nullable | Data akceptacji Regulaminu i Polityki Prywatności (migracja 004); `null` dla kont założonych przed wprowadzeniem checkboxa zgody |
| `created_at` | TIMESTAMPTZ | |

### `customers` (klientki)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `psid` | VARCHAR(50) | Messenger Page-Scoped ID, unikalny w ramach tenanta (`UNIQUE(tenant_id, psid)`) |
| `first_name` | VARCHAR(100) | Z profilu Messenger |
| `phone`, `email` | nullable | Uzupełniane opcjonalnie |
| `last_message_at` | TIMESTAMPTZ NOT NULL, default `now()` | Ostatnia wiadomość klientki do strony (migracja 009), odnawiana przy każdym zdarzeniu od niej (`touchCustomerWindow`). Messenger pozwala pisać pierwszym tylko do 24 h od niej, więc od tego zależą wiadomości proaktywne i lista oczekujących |
| `created_at` | TIMESTAMPTZ | |

### `customer_notes` (notatki o klientce, migracja 018)

Lekki profil klientki: dane widoczne wyłącznie dla salonu, klientka i bot ich nie widzą. Obsługa: `customer.service.ts` ([[Warstwa-serwisow-i-middleware]]).

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants, `ON DELETE CASCADE` | |
| `customer_id` | UUID FK → customers, `ON DELETE CASCADE` | |
| `body` | TEXT NOT NULL, CHECK 1–2000 znaków po `btrim` | Treść wpisu; bez autora, bo panel ma jedno konto salonu |
| `created_at` | TIMESTAMPTZ | Data wpisu, wyświetlana na liście (najnowsze pierwsze) |

### `customer_tags` (tagi klientki, migracja 018)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants, `ON DELETE CASCADE` | |
| `customer_id` | UUID FK → customers, `ON DELETE CASCADE` | |
| `name` | VARCHAR(30) NOT NULL, CHECK niepusta po `btrim` | Własna etykieta salonu (np. „VIP”, „alergia”) |
| `created_at` | TIMESTAMPTZ | |

Unikalny indeks `idx_customer_tags_unique_name` na `(customer_id, lower(name))`: „VIP” i „vip” to ten sam tag u jednej klientki. Limit 10 tagów na klientkę pilnuje serwis (`MAX_TAGS_PER_CUSTOMER`), nie baza. Podpowiedzi tagów to `DISTINCT` po `lower(name)` w obrębie salonu (indeks `idx_customer_tags_tenant_name`).

Liczniki wizyt (odbyte, nieobecności, odwołane, nadchodzące) nie mają własnych kolumn: wynikają z `bookings.status` (`COMPLETED`, `NO_SHOW`, `CANCELLED`, `CONFIRMED`).

### `services` (zabiegi)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `name` | VARCHAR(100) | |
| `duration_min` | INTEGER, CHECK 0 < x ≤ 480 | Czas trwania zabiegu |
| `buffer_min` | SMALLINT NOT NULL default 0, CHECK 0–240 | Przerwa po zabiegu (migracja 012): tyle minut pracownica nie przyjmie kolejnej wizyty. Wlicza się w kolizje terminów |
| `prep_notes` | TEXT nullable, CHECK ≤ 1000 znaków | Informacje dla klientki przed zabiegiem (migracja 016): wysyłane w potwierdzeniu rezerwacji i w przypomnieniu 24 h. Puste = `NULL` |
| `price` | DECIMAL(10,2), CHECK ≥ 0 | Cena (opcjonalna) |
| `show_price` | BOOLEAN default true | Czy pokazywać cenę klientce |
| `active` | BOOLEAN default true | Soft-delete: `false` = usunięty (widoczny w koszu) |
| `deleted_at` | TIMESTAMPTZ, nullable | Trwałe usunięcie (dodane w migracji 002) — `null` = niekasowany trwale |
| `created_at` | TIMESTAMPTZ | |

### `slots` (terminy)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `service_id` | UUID FK → services | |
| `staff_id` | UUID FK → staff, nullable, `ON DELETE SET NULL` | Pracownik wykonujący zabieg w tym slocie. `NULL` = slot sprzed migracji 005 lub salon bez skonfigurowanych pracowników. Wymagane na poziomie API (Zod) przy tworzeniu nowych slotów, mimo że kolumna w bazie jest nullable (patrz [[API-endpointy]]) |
| `start_time`, `end_time` | TIMESTAMPTZ, CHECK `end_time > start_time` | |
| `status` | ENUM `FREE`/`LOCKED`/`CONFIRMED` | |
| `locked_by_psid` | VARCHAR(50), nullable | PSID klientki trzymającej blokadę |
| `lock_expires_at` | TIMESTAMPTZ, nullable | Blokada wygasa po 10 minutach (`SLOT_LOCK_TIMEOUT_MIN`) |
| `created_at` | TIMESTAMPTZ | |

### `staff` (pracownicy, migracja 005)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `name` | VARCHAR(100) | Imię pracownicy |
| `active` | BOOLEAN default true | Soft-delete: `false` = usunięta (widoczna w koszu), analogicznie do `services.active` |
| `deleted_at` | TIMESTAMPTZ, nullable | Trwałe usunięcie — `null` = niekasowana trwale |
| `created_at` | TIMESTAMPTZ | |

### `staff_services` (przypisania usług, migracja 005)

Czysta tabela łącząca, bez własnego `tenant_id` (scoping tenanta idzie przez `staff.tenant_id`).

| Kolumna | Typ | Opis |
|---|---|---|
| `staff_id` | UUID FK → staff | Część PK złożonego |
| `service_id` | UUID FK → services | Część PK złożonego |
| `created_at` | TIMESTAMPTZ | |

Określa, które zabiegi dana pracownica może wykonywać — jedno źródło prawdy: `staff.service.ts::getQualifiedStaffForService`, używane zarówno przez bota (krok wyboru pracownicy), jak i frontend (filtrowany `Select` w formularzu masowego tworzenia slotów).

### `bookings` (rezerwacje)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `customer_id` | UUID FK → customers | |
| `slot_id` | UUID FK → slots | |
| `status` | ENUM `CONFIRMED`/`COMPLETED`/`NO_SHOW`/`CANCELLED` | `CONFIRMED` → `COMPLETED` automatycznie (cron, po `slots.end_time`); `NO_SHOW` (klientka się nie stawiła) oznacza ręcznie salon, można cofnąć do `COMPLETED`; `CANCELLED` jest końcowy. `COMPLETED` i `NO_SHOW` nie da się odwołać. Wartości dodane w migracji 013, backfill w 014 |
| `created_at`, `cancelled_at` | TIMESTAMPTZ | |
| `payment_status` | VARCHAR(10), `NOT NULL`, default `NONE`, CHECK (`NONE`/`PENDING`/`PAID`/`FAILED`) | Status płatności online (migracja 017), niezależny od `status`. `NONE` = bez płatności online. `PAID` jest ostateczny. Patrz [[Platnosci-online-Paymove]] |
| `payment_amount_grosze` | INTEGER, CHECK `> 0`, nullable | Kwota płatności w groszach (cała cena usługi) |
| `payment_hash` | VARCHAR(64), nullable | 10-znakowy hash płatności nadany przez Paymove (z `redirectUrl`), do odpytywania o status; `externalId` płatności to `bookings.id` |
| `payment_started_at`, `payment_paid_at` | TIMESTAMPTZ, nullable | Rozpoczęcie i opłacenie płatności; częściowy indeks `idx_bookings_payment_pending` na `payment_started_at` dla `payment_status = 'PENDING'` (cron) |

### `customer_state` (stan rozmowy bota)

| Kolumna | Typ | Opis |
|---|---|---|
| `psid` + `tenant_id` | PK złożony | |
| `state` | ENUM (patrz [[Maszyna-stanow-i-przeplyw-rezerwacji]]), od migracji 006 zawiera też `SELECT_STAFF` | |
| `selected_service_id`, `selected_staff_id`, `selected_slot_id` | FK nullable, `ON DELETE SET NULL` | Wybory bieżące w trakcie rozmowy. `selected_staff_id = NULL` oznacza też "brak preferencji" (klientka wybrała "Nie mam preferencji") |
| `reschedule_booking_id` | FK → `bookings`, nullable, `ON DELETE SET NULL` | Rezerwacja przenoszona przez klientkę („Zmień termin”, migracja 015). Gdy ustawiona, wybór godziny przenosi tę rezerwację zamiast tworzyć nową; czyszczona przy `BOOK_START`, `resetState`, `clearState` i wejściu w „Moje wizyty” |
| `updated_at` | TIMESTAMPTZ, auto-aktualizowany triggerem | |

### `activity_log` (historia akcji)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `customer_id` | UUID FK → customers, `ON DELETE SET NULL` | |
| `action` | ENUM: `BOOKING_CREATED`, `BOOKING_CANCELLED`, `BOOKING_CANCELLED_BY_SALON`, `BOOKING_NO_SHOW`, `BOOKING_NO_SHOW_REVERTED` (migracja 013), `BOOKING_RESCHEDULED` (migracja 015), `REMINDER_SENT`, `CUSTOMER_CREATED`, `SLOT_LOCKED`, `SLOT_UNLOCKED` | |
| `details` | JSONB | Dane kontekstowe (np. `booking_id`, `reason`) |
| `created_at` | TIMESTAMPTZ | |

Używane też do **deduplikacji przypomnień** (sprawdzenie czy `REMINDER_SENT` z danym `booking_id` i typem `24h`/`2h` już istnieje) oraz do czyszczenia wg retencji danych (12 miesięcy, `DATA_RETENTION_MONTHS`).

### `schedule_templates` (cykliczne szablony grafiku, migracja 007)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `service_id` | UUID FK → services | |
| `staff_id` | UUID FK → staff | Wymagane (jak w `createSlotsBulk`) — brak pojęcia "bez preferencji" na poziomie szablonu |
| `day_of_week` | SMALLINT, CHECK 0–6 | 0 = niedziela … 6 = sobota (`Date.getDay()`) |
| `start_time`, `end_time` | TIME, CHECK `end_time > start_time` | Godziny pracy w danym dniu tygodnia |
| `interval_min` | SMALLINT, nullable | `NULL` = domyślnie `duration_min` usługi |
| `horizon_weeks` | SMALLINT, nullable, CHECK 1–26 | Ruchomy horyzont generowania tego szablonu (migracja 010); `NULL` = `scheduling.generationHorizonWeeks` salonu |
| `end_date` | DATE, nullable | Ostatni dzień generowania włącznie (migracja 011); `NULL` = bez końca, szablon generuje w ruchomym horyzoncie |
| `active` | BOOLEAN default true | Soft-delete: `false` = zatrzymuje przyszłe generowanie, nie kasuje już wygenerowanych slotów |
| `deleted_at` | TIMESTAMPTZ, nullable | Trwałe usunięcie |
| `created_at` | TIMESTAMPTZ | |

### `schedule_exceptions` (wyjątki — urlopy, dni wolne, migracja 007)

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants | |
| `staff_id` | UUID FK → staff, nullable | `NULL` = wyjątek dotyczy całego salonu (np. święto) |
| `date_from`, `date_to` | DATE, CHECK `date_to >= date_from` | Zakres dat (inclusive) |
| `reason` | VARCHAR(200), nullable | Opcjonalny powód |
| `created_at` | TIMESTAMPTZ | |

Zapis wyjątku (`schedule-template.service.ts::createScheduleException`) kasuje istniejące sloty `FREE` w zakresie/dla pracownika i blokuje operację, jeśli w zakresie są już sloty `CONFIRMED`.

### `waitlist_entries` (lista oczekujących, migracja 009)

Zapisy klientek na powiadomienie o wolnym terminie; powiadomienie obowiązuje tylko w oknie 24 h od ostatniej wiadomości klientki (`customers.last_message_at`). Obsługa: `waitlist.service.ts` ([[Warstwa-serwisow-i-middleware]]).

| Kolumna | Typ | Opis |
|---|---|---|
| `id` | UUID PK | |
| `tenant_id` | UUID FK → tenants, `ON DELETE CASCADE` | |
| `customer_id` | UUID FK → customers, `ON DELETE CASCADE` | |
| `psid` | VARCHAR(100) | PSID klientki (do wysyłki) |
| `service_id` | UUID FK → services, nullable, `ON DELETE CASCADE` | `NULL` = dowolny zabieg |
| `staff_id` | UUID FK → staff, nullable, `ON DELETE SET NULL` | `NULL` = bez preferencji pracownicy |
| `status` | VARCHAR(20), CHECK, default `WAITING` | `WAITING` → `NOTIFIED` (cron znalazł termin) lub `EXPIRED` (okno 24 h minęło); salon może ręcznie ustawić `CONTACTED` / `CANCELLED` |
| `window_warning_sent_at`, `notified_at`, `closed_at` | TIMESTAMPTZ, nullable | Ostrzeżenie po 23 h (wysyłane raz), powiadomienie o terminie, zamknięcie wpisu |
| `created_at` | TIMESTAMPTZ | |

Częściowy unikalny indeks `idx_waitlist_unique_waiting` dopuszcza jeden wpis `WAITING` na klientkę + zabieg + pracownicę (`NULL` traktowany jak wspólna wartość). RLS: polityka „Users can manage own tenant waitlist”.

### `processed_webhook_events` (idempotencja webhooka FB, migracja 008)

Jedna kolumna `event_id` (unikalny klucz zdarzenia) plus `created_at`; `claimWebhookEvent` wstawia do niej klucz `<pageId>:<psid>:<mid|timestamp>`, a duplikat odrzuca. Czyszczona przez cron (wpisy starsze niż 2 dni). RLS włączone bez polityk: dostęp tylko przez klucz serwisowy.

### `post_templates` (szablony postów, migracja 003)

Globalne (nie per-tenant), seedowane w migracji: `FB_NEUTRAL_V1`, `FB_SALES_V1`, `FB_SHORT_V1`. Szczegóły struktury: [[Generator-postow-facebook]].

### `generated_posts` (wygenerowane posty, migracja 003)

Per-tenant, powiązane z `template_id` i `service_id`, przechowuje wyrenderowaną treść (`content`), listę `slot_ids` oraz status `draft`/`copied`.

## Indeksy

Kluczowe indeksy obejmują: `tenants.fb_page_id` (unique, partial), `slots(tenant_id, status)`, `slots.lock_expires_at` (partial `WHERE status = 'LOCKED'`), `bookings(tenant_id, status)`, `customers(tenant_id, psid)`, `activity_log(created_at)`. Pełna lista w `supabase/migrations/001_initial_schema.sql`.

Dodane w migracji 005: `staff(tenant_id)`, `staff(tenant_id, active)`, `staff.deleted_at` (partial), `staff_services(service_id)`, `slots.staff_id`, `slots(tenant_id, service_id, staff_id, status)`.

Dodane w migracji 018: `customer_notes(tenant_id, customer_id, created_at DESC)`, `customer_tags(customer_id, lower(name))` (unikalny), `customer_tags(tenant_id, lower(name))`.

Dodane w migracji 007: `schedule_templates(tenant_id)`, `schedule_templates(tenant_id, active)`, `schedule_templates.deleted_at` (partial), `schedule_templates(service_id, staff_id, day_of_week)`, `schedule_exceptions(tenant_id)`, `schedule_exceptions(tenant_id, staff_id, date_from, date_to)`.

## Funkcje/triggery SQL

- `update_updated_at()` — trigger aktualizujący `updated_at` na `customer_state` przy każdym UPDATE.
- `cleanup_expired_locks()` — funkcja SQL czyszcząca wygasłe blokady slotów (odpowiednik logiki w `slot.service.ts::cleanupExpiredLocks`, wywoływanej przez [[Uruchomienie-i-wdrozenie|CRON]]).
