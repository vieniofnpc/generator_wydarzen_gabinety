---
tags: [bot, messenger, state-machine]
---

# Maszyna stanów i przepływ rezerwacji

Bot Messenger jest **w pełni deterministyczny** — brak NLP, sterowanie wyłącznie przyciskami (quick replies / postbacki). Logika stanu: `apps/api/src/services/bot-state.service.ts`, orkiestracja: `bot-handler.service.ts`.

Zobacz też: [[Integracja-Facebook-Messenger]], [[Schemat-bazy-danych]]

## Stany (`CustomerState`)

`NEW → WELCOME → SELECT_SERVICE → [SELECT_STAFF] → SELECT_SLOT → CONFIRMATION → BOOKED`, plus stany boczne `MANAGE_MENU`, `CANCELLED`.

`SELECT_STAFF` (dodany w migracji 006, 2026-07-20) jest **opcjonalny** — patrz krok 3a niżej. Gdy zabieg ma ≤1 kwalifikowaną pracownicę, bot pomija go i przechodzi bezpośrednio `SELECT_SERVICE → SELECT_SLOT`.

## Dozwolone przejścia (`VALID_STATE_TRANSITIONS`, `packages/shared/src/utils/constants.ts`)

```
NEW            → WELCOME, SELECT_SERVICE
WELCOME        → SELECT_SERVICE, MANAGE_MENU
SELECT_SERVICE → SELECT_STAFF, SELECT_SLOT, WELCOME
SELECT_STAFF   → SELECT_SLOT, SELECT_SERVICE, WELCOME
SELECT_SLOT    → CONFIRMATION, SELECT_SERVICE, SELECT_STAFF, WELCOME
CONFIRMATION   → BOOKED, SELECT_SLOT, WELCOME
BOOKED         → MANAGE_MENU, SELECT_SERVICE, WELCOME
MANAGE_MENU    → CANCELLED, SELECT_SERVICE, WELCOME
CANCELLED      → SELECT_SERVICE, WELCOME
```

Nieprawidłowe przejście nie rzuca błędu — `transitionState` loguje ostrzeżenie i **zwraca bieżący stan bez zmian** (razem z nim nie zapisują się też `selected_service_id` / `selected_staff_id`). Dlatego każdy stan, w którym klientka może kliknąć „Zarezerwuj wizytę” (`BOOK_START`), musi dopuszczać przejście do `SELECT_SERVICE` — inaczej wybór zabiegu się nie zapisze, a kolejne kroki kończą się komunikatem „Użyj przycisków poniżej” (poprawione po błędzie z `MANAGE_MENU`).

> **Uwaga:** w aktualnej implementacji `bot-handler.service.ts::handleSlotSelection` po zablokowaniu slotu **od razu** wywołuje `handleConfirmBookingInternal` (auto-potwierdzenie; wyjątek: salon z płatnościami online, patrz krok 5), pomijając osobny krok interakcji w stanie `CONFIRMATION`. Stan `CONFIRMATION` jest zdefiniowany w typach/tabeli przejść, ale bieżący uproszczony flow "wybór terminu = rezerwacja" nie wykorzystuje go jako oddzielnego kroku wymagającego dodatkowego kliknięcia.

## Przebieg rozmowy krok po kroku

### 1. Pierwszy kontakt / powrót do menu (`GET_STARTED`, `BACK_TO_MENU`)

`handleGetStarted`:
1. Pobiera profil użytkownika z Graph API (`getUserProfile`).
2. `upsertCustomer` — tworzy/aktualizuje rekord klientki.
3. `resetState` → stan `WELCOME`, czyści wybory i paginację slotów.
4. Wysyła wiadomość powitalną z quick repliami: **"📅 Zarezerwuj wizytę"** (`BOOK_START`), **"📋 Moje wizyty"** (`BOOK_MANAGE`).

### 2. Start rezerwacji (`BOOK_START`)

`handleBookStart`:
1. Sprawdza limit aktywnych rezerwacji (`MAX_ACTIVE_BOOKINGS = 5`; liczą się tylko potwierdzone wizyty w przyszłości, odbyte nie) — jeśli przekroczony, wysyła `sendMaxBookingsReached` i **nie zmienia stanu**.
2. Pobiera aktywne zabiegi (`getServices(tenantId, 'active')`).
3. Wysyła listę zabiegów jako quick replies (max 10, tytuły ucinane do 20 znaków, z ceną jeśli `showPrices` i `show_price` zabiegu włączone), payload `SERVICE_<id>`.
4. Przejście → `SELECT_SERVICE`.

### 3. Wybór zabiegu (`SERVICE_<id>`)

`handleServiceSelection` (od 2026-07-20 rozgałęzia się wg liczby kwalifikowanych pracownic dla wybranej usługi, `getQualifiedStaffForService`):
- **≤1 kwalifikowana pracownica** (0 = zabieg bez skonfigurowanych pracownic, pełna kompatybilność wsteczna; 1 = wybór jednoznaczny) → **pomija krok wyboru pracownicy** i przechodzi wprost do wysyłki terminów (patrz `proceedToSlotSelection` niżej), z `staffId` = `null` lub jedyną pasującą pracownicą.
- **>1 kwalifikowana pracownica** → wysyła `sendStaffSelection` (quick replies z imionami pracownic + zawsze "Nie mam preferencji" → `STAFF_ANY` + "◀️ Wróć" → `BOOK_START`), przejście → `SELECT_STAFF` z zapisanym `selected_service_id`.

### 3a. Wybór pracownicy (`STAFF_<id>` lub `STAFF_ANY`) — krok opcjonalny

`handleStaffSelection` — payload `STAFF_ANY` mapowany jest na `staffId = null` ("brak preferencji"), payload `STAFF_<uuid>` na konkretną pracownicę. Oba przypadki wołają wspólną funkcję `proceedToSlotSelection`.

`proceedToSlotSelection(serviceId, staffId)` (współdzielona z "cichą" ścieżką pomijania w kroku 3):
1. Reset paginacji slotów dla tego `psid`.
2. `getAvailableDays` — grupuje wolne sloty (`getAvailableSlots`, horyzont 30 dni) po dniu kalendarzowym w `Europe/Warsaw`. Gdy `staffId` jest `null`, **brak filtra po pracowniku** — brane są sloty wszystkich kwalifikowanych pracownic. Sloty kolidujące z rezerwacją lub przerwą po zabiegu są już odfiltrowane (patrz [[Warstwa-serwisow-i-middleware]]).
3. Wysyła wybór dnia (`sendDaySelection`): lista z liczbą terminów na dzień i quick replies `DATE_<YYYY-MM-DD>`. Bez wolnych terminów bot proponuje listę oczekujących.
4. Przejście → `SELECT_SLOT` z zapisanymi `selected_service_id` i `selected_staff_id` (kolejne kroki — dzień i godzina — nie zmieniają stanu).

### 4. Wybór dnia i godziny (`DAYS_<n>`, `DATE_<dzień>`)

Rezerwacja terminu to dwa kroki na przyciskach, bez nowego stanu w bazie:
- **Dzień** (`DAYS_<n>`, `handleDays`) — po `DAYS_PER_PAGE` = 10 dni na stronę, przyciski „Późniejsze dni →” / „← Wcześniejsze” przesuwają offset `n`. Dane z zapamiętanej pary `selected_service_id`/`selected_staff_id`.
- **Godzina** (`DATE_<YYYY-MM-DD>` lub `DATE_<YYYY-MM-DD>_<n>`, `handleDate`) — godziny wybranego dnia, po `HOURS_PER_PAGE` = 10 na stronę, każda z payloadem `SLOT_<id>`; przycisk „📅 Inny dzień” wraca do `DAYS_0`. Gdy dzień zdążył się zapełnić, bot wraca do wyboru dnia. Duplikaty godzin przy braku preferencji pracownicy są scalane (`uniqueByStart`).
- Stary przycisk `MORE_SLOTS` jest obsługiwany jak `DAYS_0`.

### 5. Wybór terminu (`SLOT_<id>`)

`handleSlotSelection`:
0. Jeśli w stanie jest `reschedule_booking_id` → to zmiana terminu, patrz krok 7a (zamiast poniższego).
1. `lockSlot` — atomowa próba zablokowania (tylko jeśli `status = 'FREE'`). Porażka → `sendSlotTaken` (ktoś inny zdążył wcześniej).
2. Sukces → jeśli salon oferuje płatność online (`isPaymentOffered`, patrz [[Platnosci-online-Paymove]]), bot wysyła wybór „💳 Zapłać teraz” (`PAY_NOW_<slotId>`) / „🏠 Na miejscu” (`PAY_ONSITE_<slotId>`) i czeka, a slot pozostaje zablokowany (`handlePaymentChoice` wywołuje potem to samo wewnętrzne potwierdzenie). W pozostałych przypadkach **od razu** wywołuje wewnętrzne potwierdzenie rezerwacji (patrz uwaga wyżej).

### 6. Potwierdzenie rezerwacji (wewnętrzne, `handleConfirmBookingInternal`)

1. Pobiera/waliduje klientkę.
2. `createBooking` — atomowo potwierdza slot (`LOCKED→CONFIRMED`) i tworzy rekord `booking`. Błąd → `sendSlotTaken`.
3. Wysyła potwierdzenie jako **jedną wiadomość** (szablon przycisków Messengera): tekst z danymi salonu/zabiegu/pracownicy („👩 Wykonuje: …”, `staffLine`, pomijane gdy slot nie ma pracownicy)/terminu/adresu oraz — jeśli zabieg ma `services.prep_notes` — blokiem „📝 Przed wizytą:” z tą notatką (`prepNotesBlock`), a pod tekstem trzy przyciski: **"📆 Dodaj do kalendarza"** (link Google Calendar wygenerowany przez `generateGoogleCalendarUrl`), **"🔄 Zmień termin"** (`RESCHEDULE_<id>`) i **"❌ Odwołaj"** (payload `CANCEL_BOOKING_<id>`). Tekst takiej wiadomości ma limit 640 znaków; gdy `prep_notes` się nie mieszczą (mogą mieć do 1000), idą w całości w jednej dodatkowej wiadomości.
4. Bot **nie pyta** już o kolejny zabieg (usunięte 2026-12-16, żeby nie przeładowywać klientki); kolejną rezerwację klientka zaczyna z menu. Payload `BOOK_DONE` jest nadal obsługiwany dla starszych wiadomości w czatach (pożegnanie z przyciskami „Moje wizyty” i „Menu”). Limit `MAX_ACTIVE_BOOKINGS` nadal obowiązuje.
5. `clearState` → stan `WELCOME` (wewnętrznie), potem jawne przejście → `BOOKED`.
6. Tylko po wyborze „Zapłać teraz”: `startBookingPayment` i druga wiadomość z przyciskiem „💳 Zapłać online” (albo „zapłacisz na miejscu”, gdy Paymove zawiedzie). Ten krok ma własny `try/catch`, więc błąd płatności nie wygląda dla klientki jak „termin zajęty”. Dalsze losy płatności: [[Platnosci-online-Paymove]].

Istnieje też publiczny payload `CONFIRM_BOOKING` (`handleConfirmBooking`) używający `selected_slot_id` z zapisanego stanu — zapasowa ścieżka na wypadek osobnego ekranu potwierdzenia.

### 7. Zarządzanie rezerwacjami (`BOOK_MANAGE`)

`handleManageBookings` — pobiera przyszłe potwierdzone rezerwacje klientki (`getCustomerBookings`), wyświetla listę z numerami (payload `MANAGE_BOOKING_<id>` na każdą pozycję). Wejście w listę kończy ewentualną niedokończoną zmianę terminu (`clearRescheduleBooking`). Przejście → `MANAGE_MENU`.

`handleManageBooking` (`MANAGE_BOOKING_<id>`) — po wyborze numeru bot pokazuje wizytę z przyciskami „🔄 Zmień termin” (`RESCHEDULE_<id>`), „❌ Odwołaj” (`CANCEL_BOOKING_<id>`) i „◀️ Wróć”. Wcześniej wybór numeru odwoływał wizytę od razu.

### 7a. Zmiana terminu (`RESCHEDULE_<id>`)

Przeniesienie wizyty bez anulowania. Dotyczy tylko rezerwacji `CONFIRMED` z terminem w przyszłości, należącej do klientki (`getChangeableBooking`).

1. `handleRescheduleStart` — zabieg i pracownica są te same co w rezerwacji (`slot.service_id`, `slot.staff_id`). Zapisuje je w stanie razem z `reschedule_booking_id` (`setSlotSelection` — bezpośredni zapis, bo walidowane przejście do `SELECT_SLOT` bywa odrzucane). Pokazuje wybór dnia z nagłówkiem „Obecny termin: …” i przyciskiem „Wróć” → `BOOK_MANAGE`. Brak innych wolnych terminów → `sendRescheduleNoSlots`, wizyta zostaje bez zmian.
2. Dzień i godzina — te same kroki co w pkt 4 (`DAYS_<n>`, `DATE_<dzień>`).
3. `SLOT_<id>` → `handleRescheduleSlot`: `lockSlot`, sprawdzenie, że nowy slot jest tego samego zabiegu, potem `rescheduleBooking` (patrz [[Warstwa-serwisow-i-middleware]]). Porażka → `sendSlotTaken` z przyciskiem ponowienia `RESCHEDULE_<id>` (stara wizyta zostaje nietknięta). Sukces → `sendRescheduleConfirmation` („było → jest”, dodanie do kalendarza, przyciski zmiany i odwołania) i `clearState`.

Lista wolnych terminów jest ograniczona tą samą logiką kolizji co zwykła rezerwacja, więc przerwa po zabiegu (`buffer_min`) może zasłonić terminy sąsiadujące z obecną wizytą.

### 8. Anulowanie przez klientkę (`CANCEL_BOOKING_<id>`)

`handleCancelBooking` — weryfikuje, że rezerwacja należy do klientki (`booking.customer_id === customer.id`), anuluje (`cancelBooking` — zwalnia slot), wysyła potwierdzenie anulowania. Przejście → `CANCELLED`, następnie `clearState` → `WELCOME`.

### 8a. Powiadomienie z listy oczekujących

Gdy cron (`processWaitlist`, `waitlist.service.ts`) znajdzie wolny termin dla wpisu `WAITING` w oknie 24 h, wysyła ten sam schemat co zwykła rezerwacja: wybór dnia (`sendDaySelection`) z nagłówkiem „🔔 Mamy wolne terminy na …” jako wiadomość `UPDATE`, a gdy wolny jest tylko jeden dzień — od razu wybór godziny (`sendHourSelection`). Przed wysyłką `setSlotSelection` zapisuje w stanie zabieg i pracownicę z wpisu, dzięki czemu przyciski `DATE_`/`DAYS_`/`SLOT_` działają jak w normalnej rezerwacji. Dla wpisu „dowolny zabieg” zabieg wynika z najwcześniejszego wolnego slotu.

### 9. Wolny tekst

`handleTextMessage` — zawsze wysyła fallback z menu (bot nie interpretuje treści wiadomości).

### 10. Optin (link `m.me/...?ref=...`)

`handleOptin` — obecnie traktowany identycznie jak `GET_STARTED` (parametr `ref` przygotowany pod przyszłe rozróżnianie źródeł, nieużywany).

## Obsługa błędów

Każdy `try/catch` na poziomie `handleMessengerEvent` przechwytuje nieoczekiwane wyjątki i wysyła `sendFallback` — bot nigdy nie powinien "zawiesić" rozmowy bez odpowiedzi.

## Limity i stałe (`@slotbot/shared`)

| Stała | Wartość | Znaczenie |
|---|---|---|
| `SLOT_LOCK_TIMEOUT_MIN` | 10 min | Czas trzymania blokady slotu |
| `MAX_ACTIVE_BOOKINGS` | 5 | Limit jednoczesnych aktywnych (przyszłych) rezerwacji klientki |
| `BOOKING_HORIZON_DAYS` | 30 dni | Jak daleko w przód pokazywane są terminy |
| `CRON_INTERVAL_MIN` | 5 min | Częstotliwość zadań cyklicznych |
| `REMINDER_24H_MIN` / `REMINDER_2H_MIN` | 1440 / 120 min | Progi przypomnień |
| `MAX_QUICK_REPLIES` | 13 | Limit Messengera na liczbę quick replies |
| `MAX_QUICK_REPLY_TITLE_LENGTH` | 20 znaków | Limit długości tytułu quick reply |
