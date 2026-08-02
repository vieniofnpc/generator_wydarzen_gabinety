---
tags: [testy, ci, jakosc]
---

# Plan testów — siatka bezpieczeństwa pod zmiany w kodzie

Zobacz też: [[Stack-technologiczny-i-struktura-repo]], [[Warstwa-serwisow-i-middleware]], [[Maszyna-stanow-i-przeplyw-rezerwacji]], [[Zmienne-srodowiskowe]]

> Status: **plan, nic z poniższego nie jest jeszcze zaimplementowane.** Dokument opisuje docelową strategię testową i kolejność wdrożenia, ustaloną na podstawie analizy kodu z 2026-08-02.

## Kontekst

Repozytorium (pnpm monorepo: `apps/api` Fastify, `apps/web` Next.js 14, `packages/shared`) **nie ma dziś żadnej infrastruktury testowej**: Vitest jest zainstalowany w `apps/api` ale bez configu, zero plików testowych w całym repo, brak CI (`.github/workflows` nie istnieje), brak fixture'ów/mocków/seed danych. Root `package.json` ma `"test": "pnpm --parallel test"`, ale tylko `apps/api` ma skrypt `test`, który i tak zawiedzie (0 plików testowych).

Celem jest zbudowanie siatki testów regresyjnych, żeby zmiany w kodzie (nowe funkcje, refaktoryzacje) dało się bezpiecznie weryfikować automatycznie, zamiast tylko ręcznie klikając w aplikacji.

Największe ryzyko regresji w obecnym kodzie:
- **Atomowość blokowania slotów** (`FREE→LOCKED→CONFIRMED` w `slot.service.ts`) opiera się na warunkowych `UPDATE ... WHERE status='FREE'` w Postgresie — nie da się tego zweryfikować na mocku.
- **Izolacja tenantów** wymuszana wyłącznie przez ręczne `.eq('tenant_id', ...)` w kodzie serwisów (brak repozytorium/ORM) — brakujący filtr w nowym zapytaniu wycieknie dane między klientami i nic tego dziś nie wyłapie.
- **Dwa moduły z ukrytym stanem globalnym w pamięci** (`slotPagination` Map w `bot-handler.service.ts:30`, `processedMessages` Set w `middleware/webhook.ts:39`) będą przeciekać między testami, jeśli się ich nie zresetuje.
- Walidacja formularzy na froncie jest **zduplikowana i rozjeżdża się** z `packages/shared` (np. regex e-maila na stronie logowania różni się od `isValidEmail`).
- `apps/api/src/config/env.ts` woła `process.exit(1)` przy imporcie jeśli env jest niepoprawny (`import 'dotenv/config'` ładuje `.env` automatycznie) — każdy test importujący cokolwiek z API musi mieć poprawny env *przed* importem.

## Zaakceptowane decyzje

- Podejście fazowe: najpierw najtańsze i najbardziej wartościowe testy (czyste funkcje, logika serwisów), integracyjne i frontendowe później.
- Testy integracyjne bazy danych przez **lokalny Supabase CLI**, nie testcontainers ani pg-mem.
- **Playwright/E2E odłożone na później** — dopiero po ustabilizowaniu faz jednostkowych/integracyjnych/komponentowych.
- Przecieki stanu globalnego naprawiane **minimalnie** (funkcje `__resetForTests()`), nie pełnym refaktorem DI.

## 1. Narzędzia

**Vitest wszędzie** (spójność, już częściowo wpięty w `apps/api`).

- **`packages/shared`**: dodać `vitest` + `vitest.config.ts` (środowisko `node`) + skrypty `test`/`test:watch` w `package.json`. To najlepszy pierwszy cel (same czyste funkcje) i wzorzec dla reszty.
- **`apps/api`**: dodać `apps/api/vitest.config.ts` (`environment: 'node'`, `setupFiles: ['./test/setup.ts']`).
  - Rozwiązanie problemu `env.ts`: `apps/api/.env.test` (git-ignored, plus checked-in `.env.test.example`) z fikcyjnymi ale poprawnymi wg schematu wartościami; `test/setup.ts` ładuje go przez `dotenv.config({ path: '.env.test' })` **przed** resztą importów; dodatkowo `vitest.config.ts`'s `test.env` blok jako zabezpieczenie, bo Vitest wstrzykuje go przed uruchomieniem modułów.
  - Mockowanie `fetch` (dla `lib/facebook.ts`) przez `vi.stubGlobal('fetch', vi.fn())` — bez potrzeby MSW po stronie backendu.
- **`apps/web`**: Vitest + React Testing Library + `@testing-library/jest-dom` + `@testing-library/user-event` + `msw` (przechwytywanie na poziomie sieci wywołań z `apps/web/src/lib/api.ts` i Supabase auth). `apps/web/vitest.config.ts` z `environment: 'jsdom'`, `setupFiles: ['./test/setup.ts']`. Większość stron pod `apps/web/src/app/*/page.tsx` to już `'use client'` — bezpośrednio testowalne RTL bez SSR.
- Nie wprowadzać Jest — jeden runner na cały monorepo, wspólne `@vitest/coverage-v8`.

## 2. Testy integracyjne DB — lokalny Supabase CLI

`supabase/migrations/001_...` do `007_add_schedule_templates.sql` już definiują prawdziwy schemat. `supabase start` (Docker) uruchamia realnego Postgresa z tym schematem — dokładnie to, co produkcja, w przeciwieństwie do pg-mem (nie wspiera niezawodnie blokad wierszy, operatorów `->>'` używanych w `scheduler.service.ts`) czy ręcznego testcontainers (więcej pracy do odtworzenia konfiguracji Supabase).

- `apps/api/package.json`: osobny skrypt `"test:integration": "vitest run --config vitest.integration.config.ts"` — nie uruchamiany na każdym zapisie, tylko pre-push/CI (wymaga Dockera).
- `vitest.integration.config.ts` + `test/integration-setup.ts`: `supabase db reset` raz przed suitą (stosuje migracje), potem `TRUNCATE ... CASCADE` na tabelach mutowalnych (`bookings`, `slots`, `customers`, `customer_states`, `activity_log`, `generated_posts`) między testami dla szybkości.
- `.env.test` (wariant integracyjny) wskazuje na `http://127.0.0.1:54321` z domyślnymi lokalnymi kluczami Supabase CLI.
- **Test izolacji tenantów** (`apps/api/src/services/__tests__/tenant-isolation.integration.test.ts`): seeduje dwóch tenantów (A, B) z pełnym zestawem encji każdy, iteruje po liście funkcji serwisowych przyjmujących `tenantId` i asercjami sprawdza, że żadna nie zwraca danych innego tenanta — także przy bezpośrednim odpytaniu po ID cudzego rekordu. Zaprojektowane jako pętla po opisach `{name, fn}`, żeby dodanie nowej funkcji tenant-scoped było jednolinijkowe.

## 3. Fazy testów (kolejność wdrożenia)

### Faza 1 — funkcje czyste, bez I/O (najwyższe ROI)
- `packages/shared/src/utils/__tests__/validation.test.ts` — wszystkie walidatory (`isValidEmail`, `isValidPolishPhone`, `isValidUUID`, `sanitizeText`, `isValidStateTransition` dla każdego przejścia z `VALID_STATE_TRANSITIONS` + nieprawidłowe przejścia, itd.)
- `packages/shared/src/utils/__tests__/dates.test.ts` — round-tripy czasu, granice DST dla `Europe/Warsaw`, formatowanie PL
- `apps/api/src/services/__tests__/post.service.test.ts` — `renderTemplate`/`formatDate`/`formatSlotTime` dla 3 stylów postów (neutral/sales/short), brakujące placeholdery
- `apps/api/src/lib/__tests__/facebook.test.ts` (`validateWebhookSignature`) — poprawny/sfałszowany HMAC, brakujący nagłówek
- `apps/api/src/services/__tests__/slot-time-math.test.ts` — matematyka generowania slotów (`createSlotsBulk`): podział bez reszty, z resztą, przypadki brzegowe, dzień ze zmianą czasu
- *(dodane 2026-08-03)* `apps/api/src/services/__tests__/schedule-template.service.test.ts` — `isDateExcepted` (dokładny `staff_id` vs. wyjątek całosalonowy `staff_id=null`, granice zakresu dat) i logika horyzontu w `generateSlotsForTemplateWithContext` (pomijanie dni objętych wyjątkiem / już wygenerowanych) — obie funkcje pure/łatwe do odizolowania od `supabaseAdmin`
- `apps/api/src/services/__tests__/bot-messenger.service.test.ts` — obcinanie tytułów quick-reply do 20 znaków (granica dokładnie 20/21, znaki diakrytyczne PL)

### Faza 2 — logika serwisów z mockowanym `supabaseAdmin` (bez bazy testowej)
Wspólny helper `apps/api/test/mock-supabase.ts` (chainable query-builder mock).
- `bot-state.service.test.ts` — wszystkie przejścia z `VALID_STATE_TRANSITIONS`; **nieprawidłowe przejście milcząco no-opuje z ostrzeżeniem zamiast rzucić wyjątek** — jawny test blokujący to zachowanie
- `booking.service.test.ts` — `createBooking` happy path + **rollback slotu przy błędzie insertu po `confirmSlot`**; `cancelBooking`/`cancelBookingBySalon`; agregacja `getBookingStats`
- `customer.service.test.ts` — kolejność kroków kaskady GDPR w `deleteCustomer` (anulowanie rezerwacji → zwolnienie slotu → usunięcie stanu → anonimizacja logu → usunięcie klienta)
- `tenant.service.test.ts` + `lib/__tests__/crypto.test.ts` — round-trip szyfrowania tokenu FB, błąd deszyfrowania przy złym kluczu/uszkodzonym ciphertext
- `staff.service.test.ts`, `service.service.test.ts` — soft-delete (`deleted_at`), many-to-many `staff_services` (delete-then-reinsert bez duplikatów)
- `activity.service.test.ts` — `logActivity` nigdy nie rzuca wyjątku, nawet gdy insert się nie powiedzie
- `lib/__tests__/facebook.test.ts` (pozostałe funkcje) — `sendMessage` itd. z mockiem `global.fetch`, obsługa błędów Graph API

### Faza 3 — testy integracyjne na realnym Postgresie (wymaga Sekcji 2)
- `slot-locking.integration.test.ts` — **race condition**: dwa równoległe `lockSlot` na tym samym slocie, dokładnie jedno się powiedzie; `cleanupExpiredLocks` po timeout (10 min), świeże blokady nietknięte
- `customer-cascade.integration.test.ts` — pełna kaskada GDPR na realnych FK, bez naruszeń ograniczeń
- `tenant-isolation.integration.test.ts` — jak w Sekcji 2
- `booking-rollback.integration.test.ts` — wymuszony błąd insertu rezerwacji, slot faktycznie wraca do `FREE` w bazie (nie tylko wywołanie funkcji na mocku)
- `scheduler.integration.test.ts` — idempotencja przypomnień (24h/2h), podwójne uruchomienie crona nie duplikuje przypomnień — weryfikuje realnie działanie kruchego zapytania z operatorem `->>'`
- `apps/api/src/routes/__tests__/*.routes.integration.test.ts` — po jednym na zasób (auth, tenant, services, staff, slots, bookings, dashboard, posts, webhook, cron) przez `app.inject()`: 401 bez tokenu, 400 przy złej walidacji Zod, happy path CRUD, kształt odpowiedzi `{success,data|error}`
- Rozważyć tu też `bot-handler.integration.test.ts` — symulowany webhook Messengera przechodzący przez cały state machine (BOOK_START→SERVICE→STAFF→SLOT→CONFIRM_BOOKING) bezpośrednio na `handleMessengerEvent`, taniej niż prawdziwe E2E przeglądarkowe

### Faza 4 — testy komponentów frontendu (Vitest + RTL + MSW, jsdom)
- `auth/login`, `auth/register` — walidacja formularzy; **jawny test dokumentujący rozjazd** regexu e-maila na stronie logowania (`/^\S+@\S+$/`) względem `isValidEmail` z `packages/shared`
- `services`, `staff`, `bookings` — render tabeli z danymi z MSW, tworzenie/edycja/usuwanie, inwalidacja cache React Query
- `slots/page.tsx` (730 linii, najbardziej złożona strona) — walidacja formularza masowego tworzenia slotów, modal generowania postu FB, stany ładowania/błędu
- `lib/api.ts` — wstrzykiwanie tokenu Supabase, obsługa błędów non-OK i błędów sieci
- `lib/store.ts` (Zustand) — trwałość `colorScheme`, brak trwałości `user`/`tenant`

### Faza 5 — E2E smoke (Playwright, dopiero po ustabilizowaniu Faz 1–4)
Mały, celowo ograniczony zestaw: rejestracja→login→dashboard; utworzenie usługi→pracownika→masowe sloty→rezerwacja przez UI→weryfikacja w liście rezerwacji i statystykach.

## 4. Naprawa przecieków stanu globalnego

Minimalna poprawka, nie pełny refaktor DI:
- `bot-handler.service.ts`: `export function __resetSlotPaginationForTests(): void { slotPagination.clear(); }`
- `middleware/webhook.ts`: `export function __resetProcessedMessagesForTests(): void { processedMessages.clear(); }`
- Wywoływane w `beforeEach`/`afterEach` w `apps/api/test/setup.ts` (globalnie) lub lokalnie w konkretnych plikach testowych.
- Jeśli w Fazie 3 (`bot-handler.integration.test.ts`) stan globalny okaże się powtarzającym się źródłem problemów, wrócić do tematu z właściwym refaktorem DI (np. interfejs `SessionStore` z implementacją in-memory i mockowalną) — nie blokować tym wdrożenia testów teraz.

## 5. CI (GitHub Actions)

Nowy `.github/workflows/ci.yml`, trigger: `pull_request` + `push` na `main`:
1. `install` — `pnpm install --frozen-lockfile` (cache pnpm store)
2. `typecheck` — `pnpm typecheck`
3. `lint` — dziś tylko `apps/web` ma skrypt `lint` (`next lint`); `apps/api` i `packages/shared` nie mają configu ESLint. Job na start ograniczony do `apps/web`, z jawną notatką o luce (zakres dodania lintu do pozostałych pakietów do ustalenia oddzielnie)
4. `test:unit` — `pnpm --filter @slotbot/shared test && pnpm --filter @slotbot/api test && pnpm --filter @slotbot/web test` (Fazy 1, 2, 4), bez Dockera, szybkie, wymagane na każdym PR
5. `test:integration` — osobny job równoległy do `test:unit` (nie sekwencyjny), stawia Supabase CLI (Docker-in-Docker lub `supabase/setup-cli` action) i uruchamia `pnpm --filter @slotbot/api test:integration`
6. `build` — `pnpm build`, łapie błędy kompilacji Next.js, których testy mogą nie wyłapać

Wymaganie przejścia `typecheck`, `test:unit`, `test:integration`, `build` przed merge to zmiana w ustawieniach repo (branch protection), nie sam plik workflow — do zrobienia osobno.

## 6. Fixture'y / dane testowe

Brak dziś jakiejkolwiek infrastruktury fixture'ów. Plan:
- `apps/api/test/fixtures/{tenant,service,staff,slot,booking,customer}.fixture.ts` — funkcje `build<Entity>(overrides?)` zwracające poprawny obiekt z sensownymi domyślnymi wartościami (używane w testach mockowych Fazy 2)
- `apps/api/test/fixtures/seed.ts` — równoległe `seedTenant()`, `seedService(tenantId)` itd., faktycznie wstawiające rekordy przez `supabaseAdmin` do testowego Postgresa (Faza 3), budowane na tych samych domyślnych wartościach co fixture'y mockowe (jedno źródło prawdy)
- `apps/api/test/fixtures/two-tenants.ts` — seeduje tenantA/tenantB z pełnym zestawem encji, do testu izolacji tenantów
- `apps/web/test/fixtures/` — odpowiedniki jako obiekty TS (bez bazy), używane jako ciała odpowiedzi MSW i dane testowe RTL; kształty pól zgodne z `packages/shared/src/types/{api,database}.ts`, żeby rozjazd kontraktu API psuł kompilację fixture'ów
- Bez biblioteki factory (fishery/rosie) na start — 6 encji to za mało, żeby uzasadnić zależność

## Weryfikacja końcowa (po wdrożeniu każdej fazy)

1. `pnpm --filter @slotbot/shared test`, `pnpm --filter @slotbot/api test`, `pnpm --filter @slotbot/web test` — zielone lokalnie
2. `pnpm --filter @slotbot/api test:integration` — wymaga `supabase start` lokalnie, zielone
3. `pnpm typecheck` i `pnpm build` — bez regresji
4. Ręczne uruchomienie nowego workflow CI na testowym PR, potwierdzenie że wszystkie joby (`typecheck`, `lint`, `test:unit`, `test:integration`, `build`) faktycznie się wykonują i failują poprawnie na złamanym kodzie (np. tymczasowo zepsuć jeden test, sprawdzić że CI go łapie, cofnąć)

## Otwarte kwestie do decyzji przy wdrożeniu

1. **Rozjazd walidatorów web/shared** — czy testy z Fazy 4 mają tylko *dokumentować* rozjazd `/^\S+@\S+$/` vs `isValidEmail`, czy w tym samym zakresie prac naprawić `apps/web`, żeby importował `@slotbot/shared`. Rekomendacja: tylko dokumentować teraz, naprawę zgłosić jako osobny follow-up.
2. **Luki w lincie** — `apps/api` i `packages/shared` nie mają configu ESLint; zdecydować, czy dodanie go wchodzi w zakres tego samego wysiłku, czy to osobna sprawa.
3. **Wymuszenie `.eq('tenant_id', ...)` poza testami** — test izolacji tenantów to siatka bezpieczeństwa tylko na poziomie testów; do rozważenia w dłuższej perspektywie reguła lintera lub punkt w checkliście code review.

## Kluczowe pliki

- `apps/api/src/config/env.ts` — źródło problemu z `process.exit(1)` przy imporcie
- `apps/api/src/services/slot.service.ts` — logika blokowania slotów wymagająca testów na realnym Postgresie
- `apps/api/src/services/bot-handler.service.ts:30` — przeciek `slotPagination` Map
- `apps/api/src/middleware/webhook.ts:39` — przeciek `processedMessages` Set
- `packages/shared/src/utils/validation.ts` — pierwszy cel testów jednostkowych i źródło prawdy dla rozjazdu walidatorów web/shared
- `supabase/migrations/001_initial_schema.sql` … `006_add_select_staff_state.sql` — schemat do zastosowania w testowej bazie
- `apps/web/src/lib/api.ts` — granica sieciowa do przechwycenia przez MSW w testach frontendu
