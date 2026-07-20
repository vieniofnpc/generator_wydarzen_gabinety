---
tags: [backend, serwisy, middleware]
---

# Warstwa serwisów i middleware

Logika biznesowa backendu żyje w `apps/api/src/services/*.service.ts` — trasy (`routes/*.routes.ts`) są cienkie i tylko walidują wejście (Zod) oraz wywołują odpowiednie funkcje serwisowe.

Zobacz też: [[API-endpointy]], [[Schemat-bazy-danych]], [[Bezpieczenstwo-danych-RLS]]

## `tenant.service.ts`

- `getTenant` / `getTenantByPageId` — pobranie tenanta, **automatyczne odszyfrowanie** `fb_access_token`.
- `createTenant` — tworzy tenanta z domyślnymi ustawieniami (`DEFAULT_TENANT_SETTINGS`) i wiąże właścicielkę (rollback tenanta, jeśli wiązanie użytkownika się nie powiedzie).
- `connectFacebookPage` / `disconnectFacebookPage` — zapis/czyszczenie zaszyfrowanego tokenu strony.
- `updateNotificationSettings` — scalanie (merge) częściowej aktualizacji ustawień powiadomień z istniejącymi.

## `service.service.ts` (zabiegi)

- `getServices(tenantId, filter)` — `filter`: `active` / `deleted` / `all`; zawsze wyklucza trwale usunięte (`deleted_at IS NULL`).
- `createService` / `updateService`.
- `deleteService` — **soft delete**: blokuje usunięcie, jeśli istnieją przyszłe sloty `CONFIRMED` dla tego zabiegu (rzuca błąd z komunikatem zawierającym `future confirmed bookings`, mapowany w trasie na kod `HAS_BOOKINGS`).
- `restoreService` — przywraca `active = true` (tylko jeśli nie usunięto trwale).
- `permanentDeleteService` — ustawia `deleted_at`; wymaga wcześniejszego soft-delete (`active = false`), inaczej rzuca błąd.

## `slot.service.ts` (terminy)

- `getSlots` / `getAvailableSlots` / `getSlot` — odczyt z filtrami (zakres dat, status, zabieg, **od migracji 005 też pracownik** — `staffId`); `getAvailableSlots(tenantId, serviceId, staffId, limit, offset)` ogranicza się do przyszłości i horyzontu rezerwacji (`BOOKING_HORIZON_DAYS` = 30 dni). `staffId = null` oznacza "brak preferencji" — brak filtra po pracowniku, więc zwracany jest najwcześniejszy wolny slot niezależnie od tego, kto go wykonuje (dzięki istniejącemu sortowaniu po `start_time`).
- `createSlot` / `createSlotsBulk` — masowe generowanie slotów co `interval_min` w danym przedziale godzinowym dnia; wymagają teraz `staff_id` i walidują (`assertStaffQualified`), że dana pracownica jest przypisana do usługi przez `staff_services` (patrz `staff.service.ts`) — inaczej rzucają błąd mapowany na `STAFF_NOT_QUALIFIED`.
- **`lockSlot(tenantId, slotId, psid)`** — **atomowa** operacja: `UPDATE ... WHERE status = 'FREE'`. Jeśli 0 wierszy zaktualizowanych → zwraca `null` (slot już zajęty/zablokowany przez kogoś innego). To jest mechanizm zapobiegający double-bookingowi.
- `unlockSlot` — zwalnia blokadę (opcjonalnie tylko jeśli trzymana przez dany `psid`).
- **`confirmSlot(tenantId, slotId, psid)`** — atomowo zmienia `LOCKED` (trzymany przez ten `psid`) na `CONFIRMED`.
- `releaseSlot` — cofnięcie do `FREE` (przy anulowaniu rezerwacji).
- `deleteSlot` — blokowane dla slotów `CONFIRMED`.
- `cleanupExpiredLocks()` — masowe zwolnienie slotów `LOCKED` z `lock_expires_at < now()`; wywoływane przez [[Uruchomienie-i-wdrozenie|scheduler]].

## `staff.service.ts` (pracownicy, dodane 2026-07-20)

Struktura analogiczna do `service.service.ts` (CRUD + soft-delete/restore/permanent-delete).

- `getStaff(tenantId, filter, serviceId?)` — `filter`: `active`/`deleted`/`all`; jeśli podano `serviceId`, ogranicza wynik do pracownic przypisanych do tej usługi (dwa zapytania sekwencyjne: najpierw `staff_services`, potem `staff.in('id', ...)` — zgodnie ze stylem kodu unikającym złożonych embedded-filter joinów Supabase).
- `getQualifiedStaffForService(tenantId, serviceId)` — cienki wrapper na `getStaff(tenantId, 'active', serviceId)`; **jedyne źródło prawdy** o tym, kto może wykonać dany zabieg — używane zarówno przez bota (`bot-handler.service.ts`), jak i przez `slot.service.ts` (walidacja przy tworzeniu slotów).
- `createStaff` / `updateStaff` / `restoreStaff` / `permanentDeleteStaff` — jak w `service.service.ts`.
- `deleteStaff` — soft delete, blokowane jeśli istnieją przyszłe sloty `CONFIRMED` przypisane do tej pracownicy (`staff_id`).
- `getStaffServiceIds` / `setStaffServices` — odczyt/zapis przypisań w `staff_services`; zapis to delete-then-insert (bez transakcji SQL, spójne z resztą kodu), poprzedzony walidacją, że wszystkie `service_id` należą do tenanta.

## `booking.service.ts` (rezerwacje)

- `getBookings` / `getTodayBookings` / `getCustomerBookings` / `getBooking` — odczyty z JOIN do `customers` i `slots→services→staff` (dołączenie `staff` dodane w migracji 005 — pracownik wynika transitywnie przez `booking.slot.staff`, brak osobnej kolumny `staff_id` na `bookings`).
- **`createBooking(tenantId, customerId, slotId, psid)`** — najpierw `confirmSlot` (atomowo), potem insert do `bookings`. Jeśli insert się nie powiedzie, **rollback**: `releaseSlot`. Loguje `BOOKING_CREATED` w `activity_log`.
- `cancelBooking` — anulowanie przez klientkę (status → `CANCELLED`, `cancelled_at`), zwalnia slot, loguje `BOOKING_CANCELLED`.
- `cancelBookingBySalon` — analogiczne, ale loguje `BOOKING_CANCELLED_BY_SALON` z opcjonalnym `reason`, zwraca też dane klientki (do wysyłki powiadomienia).
- `countActiveBookings` — użyte do wymuszenia limitu `MAX_ACTIVE_BOOKINGS` (3) w bocie.
- `getBookingStats` — agreguje liczby rezerwacji/zrealizowanych/anulowanych dla dziś/tygodnia/miesiąca w jednym zapytaniu + przetwarzaniu w pamięci.

## `customer.service.ts` (klientki)

- `getCustomerByPsid` / `upsertCustomer` — tworzy klientkę przy pierwszym kontakcie lub aktualizuje `first_name`, jeśli się zmieniło. Loguje `CUSTOMER_CREATED` przy nowym rekordzie.
- `deleteCustomer` — realizacja RODO (patrz [[Bezpieczenstwo-danych-RLS]]): anuluje rezerwacje, zwalnia sloty, usuwa `customer_state`, anonimizuje `activity_log`, usuwa rekord.

## `activity.service.ts`

- `logActivity` — insert do `activity_log`; **nigdy nie rzuca wyjątku** (błąd logowania nie może przerwać głównego flow — tylko `console.error` i zwrot obiektu zastępczego).
- `getActivityLogs` — odczyt z filtrami i paginacją.
- `cleanupOldLogs(retentionMonths=12)` — usuwa wpisy starsze niż retencja.

## `bot-state.service.ts` — maszyna stanów

Zarządza tabelą `customer_state`. Kluczowe funkcje: `getOrCreateState`, `transitionState` (waliduje przejście przez `isValidStateTransition` z `@slotbot/shared`; przejście niedozwolone → tylko `console.warn`, zwraca stan bieżący **bez rzucania błędu**), `resetState`, `clearState`. Szczegóły stanów: [[Maszyna-stanow-i-przeplyw-rezerwacji]].

## `bot-handler.service.ts` — orkiestrator rozmowy

Główny punkt wejścia: `handleMessengerEvent(pageId, senderPsid, event)`. Mapuje `pageId` → tenant, obsługuje trzy typy zdarzeń (`postback`/`quick_reply`, `optin`, `message`). Pełny opis przepływu, w tym krok wyboru pracownicy (`SELECT_STAFF`): [[Maszyna-stanow-i-przeplyw-rezerwacji]].

Warto zauważyć: **paginacja slotów** (`slotPagination`) jest trzymana **w pamięci procesu** (`Map<psid, offset>`), a nie w bazie — nie przetrwa restartu/skalowania poziomego serwera. To świadome uproszczenie MVP.

## `bot-messenger.service.ts` — wysyłka wiadomości

Zbiór funkcji budujących i wysyłających konkretne wiadomości Messenger (powitanie, wybór zabiegu, **wybór pracownicy** (`sendStaffSelection`, dodane 2026-07-20), wybór terminu, potwierdzenie z kartą i przyciskami, lista "moje wizyty", komunikaty błędów, przypomnienia, anulowanie przez salon). Korzysta z `lib/facebook.ts::sendMessage`.

## `scheduler.service.ts` — zadania CRON

`runScheduledTasks()`:
1. `cleanupExpiredLocks()` (z `slot.service`).
2. `sendExpiredLockNotifications()` — **jawny no-op** (udokumentowany w kodzie): `cleanupExpiredLocks()` czyści `locked_by_psid` przy wygaśnięciu blokady, więc nie ma wiarygodnego sposobu odpytania "niedawno wygasłe blokady" bez osobnego śledzenia wygaśnięć (np. przez `activity_log`); logika oparta jest na czyszczeniu blokad i maszynie stanów.
3. `send24hReminders()` / `send2hReminders()` — znajdują rezerwacje `CONFIRMED`, których `slot.start_time` przypada za ~24h/~2h (okno ±5 minut), sprawdzają flagę w `tenant.settings.notifications`, deduplikują przez `activity_log` (`REMINDER_SENT` + `details.booking_id` + `details.type`), wysyłają wiadomość z `MESSAGE_TAG` (poza oknem 24h standardowej odpowiedzi Messenger).

## Middleware

- **`middleware/auth.ts::requireAuth`** — weryfikacja JWT + wyciągnięcie `tenantId`/`userId` (patrz [[Bezpieczenstwo-danych-RLS]]).
- **`middleware/webhook.ts`** — walidacja podpisu HMAC webhooka FB + idempotencja wiadomości (in-memory `Set`, limit 10 000 wpisów).

## `lib/facebook.ts` — klient Graph API

`sendMessage` (Send API, z obsługą `MESSAGE_TAG` dla przypomnień), `getUserProfile`, `validateWebhookSignature`, `exchangeToken` (krótkożyjący → długożyjący token), `getPageAccessToken`, `setupMessengerProfile` (Get Started + persistent menu), `subscribePageToWebhook` (subskrypcja pól `messages`, `messaging_postbacks`), `replyToComment` (prywatna odpowiedź na komentarz — przygotowane pod funkcję auto-reply, nieużywane jeszcze w pełni w handlerze).
