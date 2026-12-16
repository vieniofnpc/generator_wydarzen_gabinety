---
tags: [backend, serwisy, middleware]
---

# Warstwa serwisów i middleware

Logika biznesowa backendu żyje w `apps/api/src/services/*.service.ts` — trasy (`routes/*.routes.ts`) są cienkie i tylko walidują wejście (Zod) oraz wywołują odpowiednie funkcje serwisowe.

Zobacz też: [[Platnosci-online-Paymove]], [[API-endpointy]], [[Schemat-bazy-danych]], [[Bezpieczenstwo-danych-RLS]]

## `tenant.service.ts`

- `getTenant` / `getTenantByPageId` — pobranie tenanta, **automatyczne odszyfrowanie** `fb_access_token`.
- `createTenant` — tworzy tenanta z domyślnymi ustawieniami (`DEFAULT_TENANT_SETTINGS`) i wiąże właścicielkę (rollback tenanta, jeśli wiązanie użytkownika się nie powiedzie).
- `connectFacebookPage` / `disconnectFacebookPage` — zapis/czyszczenie zaszyfrowanego tokenu strony.
- `updateNotificationSettings` — scalanie (merge) częściowej aktualizacji ustawień powiadomień z istniejącymi.
- `updateSchedulingSettings` *(dodane 2026-08-03)* — analogiczny merge dla `settings.scheduling` (`generationHorizonWeeks`), używany przez cykliczne szablony grafiku.
- `updatePaymentSettings` *(2026-12-16)* — zapis `settings.payments` (`enabled`, `iban`, `holderName`); walidację (IBAN, konfiguracja Paymove) robi trasa `PATCH /tenant/payments`.

## `service.service.ts` (zabiegi)

- `getServices(tenantId, filter)` — `filter`: `active` / `deleted` / `all`; zawsze wyklucza trwale usunięte (`deleted_at IS NULL`).
- `createService` / `updateService`.
- `deleteService` — **soft delete**: blokuje usunięcie, jeśli istnieją przyszłe sloty `CONFIRMED` dla tego zabiegu (rzuca błąd z komunikatem zawierającym `future confirmed bookings`, mapowany w trasie na kod `HAS_BOOKINGS`).
- `restoreService` — przywraca `active = true` (tylko jeśli nie usunięto trwale).
- `permanentDeleteService` — ustawia `deleted_at`; wymaga wcześniejszego soft-delete (`active = false`), inaczej rzuca błąd.

## `slot.service.ts` (terminy)

- `getSlots` / `getAvailableSlots` / `getSlot` — odczyt z filtrami (zakres dat, status, zabieg, **od migracji 005 też pracownik** — `staffId`); `getAvailableSlots(tenantId, serviceId, staffId, limit, offset)` ogranicza się do przyszłości i horyzontu rezerwacji (`BOOKING_HORIZON_DAYS` = 30 dni). `staffId = null` oznacza "brak preferencji" — brak filtra po pracowniku, więc zwracany jest najwcześniejszy wolny slot niezależnie od tego, kto go wykonuje (dzięki istniejącemu sortowaniu po `start_time`).
- `createSlot` / `createSlotsBulk` — masowe generowanie slotów co `interval_min` w danym przedziale godzinowym dnia; wymagają teraz `staff_id` i walidują (`assertStaffQualified`, eksportowana i reużywana przez `schedule-template.service.ts`), że dana pracownica jest przypisana do usługi przez `staff_services` (patrz `staff.service.ts`) — inaczej rzucają błąd mapowany na `STAFF_NOT_QUALIFIED`. `createSlotsBulk` jest jedynym miejscem z matematyką interwałów dnia — reużywana zarówno przez ręczne tworzenie (`POST /slots/bulk`), jak i generowanie z cyklicznych szablonów.
- `getAvailableDays(tenantId, serviceId, staffId)` i `uniqueByStart` — dni z wolnymi terminami (w `Europe/Warsaw`) oraz scalanie tej samej godziny u wielu pracownic; współdzielone przez bota (wybór dnia, zmiana terminu) i powiadomienia z listy oczekujących.
- **Kolizje terminów (`getBusyRanges` / `overlapsBusy`)** — zajęty przedział pracownicy to jej sloty `CONFIRMED` oraz `LOCKED` z niewygasłą blokadą, wydłużone o `services.buffer_min` zabiegu. Wolny slot tej samej pracownicy, który na taki przedział nachodzi (także z innego zabiegu), jest: ukrywany w `getAvailableSlots` (widok klientki), odrzucany w `lockSlot` oraz oznaczany `blocked: true` w `getSlots` (panel). Własna przerwa kandydata też wchodzi do porównania.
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

## `schedule-template.service.ts` (cykliczne szablony grafiku, dodane 2026-08-03)

Struktura CRUD analogiczna do `staff.service.ts` (soft-delete/restore/permanent-delete), plus logika generowania:

- `getScheduleTemplates` / `getScheduleTemplate` / `createScheduleTemplate` / `updateScheduleTemplate` — walidują usługę (`getService`) i kwalifikację pracownicy (`assertStaffQualified`) jak `createSlotsBulk`.
- `deleteScheduleTemplate` (soft) — zatrzymuje tylko przyszłe generowanie, **nie kasuje** już wygenerowanych slotów (świadomy wybór — brak destrukcyjnego efektu ubocznego przy usunięciu).
- `getScheduleExceptions` / `createScheduleException` / `deleteScheduleException` — `createScheduleException` blokuje zapis, jeśli w zakresie dat są już sloty `CONFIRMED` (dla pracownika lub całego salonu, gdy `staff_id = null`), w przeciwnym razie kasuje istniejące `FREE` sloty w zakresie.
- **`generateSlotsForTemplateWithContext`** — rdzeń generowania: dla każdego dnia w horyzoncie (`template.horizon_weeks`, a gdy `null` — ustawienie salonu) pasującego do `day_of_week` i nie późniejszego niż `template.end_date`, pomija dni objęte wyjątkiem (`isDateExcepted`) lub takie, dla których sloty już istnieją (`slotsExistForDay` — idempotencja), inaczej woła **`slot.service.ts::createSlotsBulk`** (brak duplikacji matematyki interwałów). Błędy per-dzień są łapane i logowane, nie przerywają reszty pętli.
- `generateSlotsForTemplate(tenantId, template)` — generowanie **natychmiastowe** dla jednego szablonu (wołane synchronicznie z tras `POST`/`PATCH /schedule-templates`, żeby właścicielka od razu zobaczyła efekt).
- `generateSlotsFromTemplates()` — generowanie **zbiorcze** po wszystkich tenantach i aktywnych szablonach, wołane z crona (patrz `scheduler.service.ts` niżej); horyzont (`generationHorizonWeeks`) czytany z `tenant.settings.scheduling`, domyślnie `SCHEDULE_GENERATION_DEFAULT_HORIZON_WEEKS` (8 tygodni) jeśli brak w ustawieniach.

## `booking.service.ts` (rezerwacje)

- `getBookings` / `getTodayBookings` / `getCustomerBookings` / `getBooking` — odczyty z JOIN do `customers` i `slots→services→staff` (dołączenie `staff` dodane w migracji 005 — pracownik wynika transitywnie przez `booking.slot.staff`, brak osobnej kolumny `staff_id` na `bookings`).
- **`createBooking(tenantId, customerId, slotId, psid)`** — najpierw `confirmSlot` (atomowo), potem insert do `bookings`. Jeśli insert się nie powiedzie, **rollback**: `releaseSlot`. Loguje `BOOKING_CREATED` w `activity_log`.
- **`rescheduleBooking(tenantId, bookingId, newSlotId, psid)`** — przeniesienie `CONFIRMED` rezerwacji (z terminem w przyszłości) na inny slot, wcześniej zablokowany przez `psid`. Kolejność chroni klientkę: `confirmSlot` nowego slotu → `UPDATE bookings SET slot_id` (warunkowo `status = 'CONFIRMED'`; porażka zwalnia nowy slot) → `releaseSlot` starego. Kasuje wpisy `REMINDER_SENT` tej rezerwacji, żeby przypomnienia poszły na nowy termin, i loguje `BOOKING_RESCHEDULED` (`from_slot_id`, `to_slot_id`).
- `cancelBooking` — anulowanie przez klientkę (status → `CANCELLED`, `cancelled_at`), zwalnia slot, loguje `BOOKING_CANCELLED`.
- `cancelBookingBySalon` — analogiczne, ale loguje `BOOKING_CANCELLED_BY_SALON` z opcjonalnym `reason`, zwraca też dane klientki (do wysyłki powiadomienia).
- `countActiveBookings` — użyte do wymuszenia limitu `MAX_ACTIVE_BOOKINGS` (5) w bocie; liczy tylko potwierdzone rezerwacje z terminem w przyszłości (odbyte przechodzą w `COMPLETED` przy najbliższym przebiegu crona, a do tego czasu odsiewa je sprawdzenie `start_time`).
- `getBookingStats` — agreguje liczby rezerwacji/zrealizowanych/anulowanych/nieobecności (`no_show`) dla dziś/tygodnia/miesiąca w jednym zapytaniu + przetwarzaniu w pamięci.
- **Cykl życia statusu rezerwacji** (`VALID_BOOKING_STATUS_TRANSITIONS`, `isValidBookingStatusTransition` w `packages/shared`): `CONFIRMED` → `COMPLETED` (cron) / `NO_SHOW` / `CANCELLED`; `COMPLETED` ↔ `NO_SHOW`; `CANCELLED` końcowy. `cancelBooking` i `cancelBookingBySalon` przyjmują tylko `CONFIRMED` (`assertCancellable`) — odbytej wizyty nie można odwołać, bo zwolniłoby to slot z przeszłości.
- **`markCompletedBookings()`** — wołane z crona: rezerwacje `CONFIRMED` z `slot.end_time` w przeszłości → `COMPLETED` (partiami po 500, idempotentne; błąd nie blokuje reszty zadań crona).
- **`markBookingNoShow` / `revertBookingNoShow`** — ręczne oznaczenie nieobecności (dopiero gdy `slot.start_time` minął; z `CONFIRMED` lub `COMPLETED`) i jego cofnięcie do `COMPLETED`. Logują `BOOKING_NO_SHOW` / `BOOKING_NO_SHOW_REVERTED`; zmiana statusu jest warunkowa (`.eq('status', <poprzedni>)`), więc równoległa zmiana nie zostanie nadpisana.
- `getBookings` dokleja do każdej rezerwacji `customer_no_shows` (liczba nieobecności klientki). `getTodayBookings` zwraca rezerwacje `CONFIRMED`, `COMPLETED` i `NO_SHOW` (nie odwołane).

## `payment.service.ts` (płatności online, 2026-12-16)

Opcjonalna płatność Paymove za rezerwację; pełny opis przepływu, statusów i konfiguracji: [[Platnosci-online-Paymove]].

- `getPaymentAmountGrosze(service)` / `isPaymentOffered(tenant, service)` — czy bot ma zaproponować płatność (włączona w salonie, poprawny IBAN, Paymove skonfigurowany, usługa z ceną); cena przeliczana na grosze z zaokrągleniem (`toGrosze`).
- `startBookingPayment(tenant, booking)` — tworzy płatność w Paymove (`externalId` = id rezerwacji, IBAN salonu w każdej płatności) i zapisuje `payment_status = PENDING`; zwraca link albo `null`, gdy Paymove zawiedzie (rezerwacja zostaje bez płatności online).
- `handlePaymentCompleted(bookingId)` / `handlePaymentFailed(bookingId)` — atomowe, idempotentne przejścia `PENDING`/`FAILED` → `PAID` oraz `PENDING` → `FAILED` (`PAID` nie da się nadpisać) wraz z wiadomością do klientki; błąd wysyłki wiadomości nie psuje przetwarzania webhooka. Nie logują do `activity_log`, bo nowe wartości enuma `activity_action` wymagałyby osobnej migracji.
- `processPendingPayments()` — krok crona rozstrzygający płatności `PENDING` starsze niż 15 min (pyta Paymove o status; po 15 min bez płatności `FAILED`).

`lib/paymove.ts` to cienki klient HTTP bez SDK: `createPayment`, `getPaymentStatus`, `verifyWebhookSignature`, `toGrosze`, `isValidPolishIban`, `isPaymoveConfigured`.

## `waitlist.service.ts` (lista oczekujących)

„Powiadom mnie o wolnych terminach”: klientka zapisuje się, gdy nie ma wolnych terminów (payload `WAITLIST_JOIN_<id>`). Ponieważ Messenger pozwala pisać pierwszym tylko w oknie 24 h od ostatniej wiadomości klientki (patrz [[Integracja-Facebook-Messenger]]), cały mechanizm jest związany z tym oknem: powiadomienie wychodzi tylko w oknie, po 23 h (`WAITLIST_WARNING_AFTER_HOURS`) klientka dostaje ostrzeżenie, a po 24 h wpis wygasa (salon nadal go widzi).

- `touchCustomerWindow(tenantId, psid)` — ustawia `customers.last_message_at = now()`; wołane na początku obsługi każdego zdarzenia od klientki i przy zapisie na listę.
- `joinWaitlist(tenantId, customerId, psid, serviceId, staffId)` — dodaje wpis `WAITING` albo odświeża istniejący tej klientki dla tego samego zabiegu (`serviceId = null` = dowolny zabieg; pracownica jest przy odświeżaniu celowo pomijana, bo ponowny zapis z ostrzeżenia niesie tylko zabieg) i zeruje `window_warning_sent_at`. Zwraca koniec okna (`windowEnd`).
- `getWaitlist(tenantId, status?)` / `updateWaitlistStatus(tenantId, entryId, 'CONTACTED' | 'CANCELLED')` — dla panelu salonu (trasy `waitlist.routes.ts`, prefiks `/waitlist`): lista do 200 wpisów z klientką, zabiegiem, pracownicą i `window_expires_at` oraz ręczna zmiana statusu (dozwolona z `WAITING`, `NOTIFIED`, `EXPIRED`).
- **`processWaitlist()`** — krok crona dla wpisów `WAITING` (do 500 na przebieg, najstarsze pierwsze), dla każdego kolejno: (1) okno zamknięte → `EXPIRED`; (2) jest wolny termin w horyzoncie rezerwacji (jej zabieg lub, dla „dowolnego”, zabieg najwcześniejszego wolnego slotu; tylko aktywne, nieusunięte zabiegi, z filtrem pracownicy, jeśli była wybrana) → zapamiętuje wybór w stanie rozmowy (`setSlotSelection`), wysyła `sendWaitlistSlotsAvailable` i ustawia `NOTIFIED`; (3) brak terminu, a minęły 23 h → jednorazowe `sendWaitlistWindowClosing` (`window_warning_sent_at`). Błąd jednego wpisu nie przerywa pozostałych; wynik: `{ notified, warned, expired }`.

## `customer.service.ts` (klientki)

- `getCustomerByPsid` / `upsertCustomer` — tworzy klientkę przy pierwszym kontakcie lub aktualizuje `first_name`, jeśli się zmieniło. Loguje `CUSTOMER_CREATED` przy nowym rekordzie.
- `deleteCustomer` — realizacja RODO (patrz [[Bezpieczenstwo-danych-RLS]]): anuluje rezerwacje, zwalnia sloty, usuwa `customer_state`, anonimizuje `activity_log`, usuwa rekord.
- **Profil klientki** (migracja 018, trasy `customers.routes.ts`, prefiks `/customers`, opis w [[API-endpointy]]):
  - `getCustomerList(tenantId, search?)` — klientki z tagami, licznikami i datą ostatniej wizyty; trzy zapytania (klientki, tagi, rezerwacje salonu), filtr `search` i zliczanie w pamięci.
  - `getCustomerProfile(tenantId, customerId)` — `null` dla klientki spoza salonu; historia wizyt z `getBookings({ customerId })`.
  - `countVisitStats(statuses)` — jedyne miejsce liczenia: `COMPLETED` → odbyte, `NO_SHOW` → nieobecności, `CANCELLED` → odwołane, `CONFIRMED` → nadchodzące. „Odbyta” wynika z crona `markCompletedBookings`, nieobecność to ręczna korekta (patrz `booking.service.ts`).
  - `addCustomerNote` / `deleteCustomerNote`, `addCustomerTag` / `removeCustomerTag`, `getTagSuggestions` — każda funkcja sprawdza `tenant_id`; błędy domenowe (`Customer not found`, `Note not found`, `Tag not found`, `Too many tags`) trasa mapuje na kody HTTP.
  - `addCustomerTag` normalizuje nazwę (`normalizeTagName`), porównuje bez względu na wielkość liter i przy duplikacie zwraca istniejący tag.

## `activity.service.ts`

- `logActivity` — insert do `activity_log`; **nigdy nie rzuca wyjątku** (błąd logowania nie może przerwać głównego flow — tylko `console.error` i zwrot obiektu zastępczego).
- `getActivityLogs` — odczyt z filtrami i paginacją.
- `cleanupOldLogs(retentionMonths=12)` — usuwa wpisy starsze niż retencja.

## `bot-state.service.ts` — maszyna stanów

Zarządza tabelą `customer_state`. Kluczowe funkcje: `getOrCreateState`, `transitionState` (waliduje przejście przez `isValidStateTransition` z `@slotbot/shared`; przejście niedozwolone → tylko `console.warn`, zwraca stan bieżący **bez rzucania błędu**), `resetState`, `clearState`. Szczegóły stanów: [[Maszyna-stanow-i-przeplyw-rezerwacji]].

## `bot-handler.service.ts` — orkiestrator rozmowy

Główny punkt wejścia: `handleMessengerEvent(pageId, senderPsid, event)`. Mapuje `pageId` → tenant, odnawia klientce okno 24 h (`touchCustomerWindow`), obsługuje trzy typy zdarzeń (`postback`/`quick_reply`, `optin`, `message`). Pełny opis przepływu, w tym krok wyboru pracownicy (`SELECT_STAFF`): [[Maszyna-stanow-i-przeplyw-rezerwacji]].

Warto zauważyć: **paginacja slotów** (`slotPagination`) jest trzymana **w pamięci procesu** (`Map<psid, offset>`), a nie w bazie — nie przetrwa restartu/skalowania poziomego serwera. To świadome uproszczenie MVP.

## `bot-messenger.service.ts` — wysyłka wiadomości

Zbiór funkcji budujących i wysyłających konkretne wiadomości Messenger (powitanie, wybór zabiegu, **wybór pracownicy** (`sendStaffSelection`, dodane 2026-07-20), wybór terminu, potwierdzenie wizyty w **jednej wiadomości** (szablon przycisków: tekst z podsumowaniem + „Dodaj do kalendarza”, „Zmień termin”, „Odwołaj”; limit tekstu to 640 znaków, więc bardzo długie `prep_notes` idą jako jedna dodatkowa wiadomość), wiadomości płatności (wybór „Zapłać teraz” / „Na miejscu”, link do płatności, przyjęcie i niepowodzenie płatności), lista "moje wizyty", komunikaty błędów, przypomnienia, anulowanie przez salon). Korzysta z `lib/facebook.ts::sendMessage`.

## `scheduler.service.ts` — zadania CRON

`runScheduledTasks()`:
1. `cleanupExpiredLocks()` (z `slot.service`), a zaraz po nim `markCompletedBookings()` (z `booking.service`) — zakończone wizyty dostają status `COMPLETED`; wynik w odpowiedzi crona jako `bookingsCompleted`.
1a. `processPendingPayments()` *(2026-12-16, z `payment.service.ts`)* — rozstrzyga nieopłacone płatności online (patrz [[Platnosci-online-Paymove]]); błąd nie blokuje reszty zadań, wynik w odpowiedzi crona jako `payments`.
1b. Czyszczenie `processed_webhook_events` — usuwa wpisy idempotencji webhooka FB starsze niż 2 dni.
2. `sendExpiredLockNotifications()` — **jawny no-op** (udokumentowany w kodzie): `cleanupExpiredLocks()` czyści `locked_by_psid` przy wygaśnięciu blokady, więc nie ma wiarygodnego sposobu odpytania "niedawno wygasłe blokady" bez osobnego śledzenia wygaśnięć (np. przez `activity_log`); logika oparta jest na czyszczeniu blokad i maszynie stanów.
3. `send24hReminders()` / `send2hReminders()` — znajdują rezerwacje `CONFIRMED`, których `slot.start_time` przypada za ~24h/~2h (okno ±5 minut), sprawdzają flagę w `tenant.settings.notifications`, deduplikują przez `activity_log` (`REMINDER_SENT` + `details.booking_id` + `details.type`), wysyłają przez `sendReminder`: w oknie 24 h od ostatniej wiadomości klientki zwykła wiadomość `UPDATE`, poza oknem szablon Utility (patrz [[Integracja-Facebook-Messenger]]).
4. `generateSlotsFromTemplates()` *(dodane 2026-08-03, z `schedule-template.service.ts`)* — dogenerowuje sloty z cyklicznych szablonów grafiku dla wszystkich tenantów, utrzymując rolling horizon; idempotentne (bezpieczne przy powtarzalnym wywołaniu co 5 minut), błędy per-tenant/szablon nie przerywają reszty. Wynik (`slotsGenerated`) dołączany do odpowiedzi `POST /cron/run`.
5. `processWaitlist()` *(z `waitlist.service.ts`)* — powiadamia, ostrzega albo wygasza wpisy listy oczekujących (opis wyżej); wynik w odpowiedzi crona jako `waitlist: { notified, warned, expired }`. Błąd w którymś z kroków trafia do `errors` w odpowiedzi crona.

## Middleware

- **`middleware/auth.ts::requireAuth`** — weryfikacja JWT + wyciągnięcie `tenantId`/`userId` (patrz [[Bezpieczenstwo-danych-RLS]]).
- **`middleware/webhook.ts`** — walidacja podpisu HMAC webhooka FB (`validateFacebookSignature`) + idempotencja zdarzeń (`claimWebhookEvent`): atomowy insert klucza zdarzenia do tabeli `processed_webhook_events` (unikalny `event_id`), więc deduplikacja działa między instancjami serverless; wpisy starsze niż 2 dni czyści cron. Webhook Paymove weryfikuje podpis we własnym handlerze (`lib/paymove.ts`), nie tym middlewarem.

## `lib/facebook.ts` — klient Graph API

`sendMessage` (Send API, `messaging_type` `RESPONSE` lub `UPDATE`), `sendUtilityMessage` / `ensureUtilityTemplate` (szablony Utility poza oknem 24 h), `getUserProfile`, `validateWebhookSignature`, `exchangeToken` (krótkożyjący → długożyjący token), `getPageAccessToken`, `setupMessengerProfile` (Get Started + persistent menu), `subscribePageToWebhook` (subskrypcja pól `messages`, `messaging_postbacks`), `replyToComment` (prywatna odpowiedź na komentarz — przygotowane pod funkcję auto-reply, nieużywane jeszcze w pełni w handlerze).
