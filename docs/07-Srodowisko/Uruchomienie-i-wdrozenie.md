---
tags: [konfiguracja, deployment, vercel, dev]
---

# Uruchomienie lokalne i wdrożenie

Zobacz też: [[Zmienne-srodowiskowe]], [[Stack-technologiczny-i-struktura-repo]]

## Wymagania

- Node.js **v20+** (`.nvmrc`)
- pnpm **>= 8.0.0**
- Projekt Supabase (baza + Auth)
- Aplikacja Facebook z produktem Messenger skonfigurowanym (App ID/Secret, webhook)

## Komendy (uruchamiane z katalogu głównego repo)

| Komenda | Opis |
|---|---|
| `pnpm dev` | Uruchamia równolegle `apps/api` (port 3001) i `apps/web` (port 3000) |
| `pnpm dev:api` | Tylko backend |
| `pnpm dev:web` | Tylko frontend |
| `pnpm build` | Build wszystkich aplikacji |
| `pnpm typecheck` | Sprawdzenie typów TypeScript w całym monorepo |
| `pnpm lint` | Lint wszystkich pakietów |
| `pnpm test` | Testy (Vitest) |
| `pnpm --filter api test src/services/booking.service.test.ts` | Uruchomienie pojedynczego pliku testowego |

## Migracje bazy danych

Migracje SQL leżą w `supabase/migrations/` i są stosowane przez Supabase CLI (`supabase/config.toml` w repo wskazuje na konfigurację lokalnego/zdalnego projektu):

1. `001_initial_schema.sql` — schemat bazowy (tenants, users, customers, services, slots, bookings, customer_state, activity_log), enumy, RLS, funkcje pomocnicze.
2. `002_add_services_deleted_at.sql` — dodanie kolumny `deleted_at` do `services` (trwałe usuwanie).
3. `003_post_templates_and_generated_posts.sql` — tabele generatora postów + seed 3 domyślnych szablonów.
4. `004_add_terms_acceptance.sql` — kolumna `users.terms_accepted_at` (data akceptacji Regulaminu i Polityki Prywatności przy rejestracji).
5. `005_add_staff.sql` — tabele `staff`, `staff_services`, kolumna `slots.staff_id` i `customer_state.selected_staff_id` (funkcja multi-pracownik).
6. `006_add_select_staff_state.sql` — wartość `SELECT_STAFF` w enumie `customer_state_status` (osobna migracja, bo Postgres nie pozwala użyć nowo dodanej wartości enuma w tej samej transakcji, w której ją dodano).

Szczegóły schematu: [[Schemat-bazy-danych]].

## Wdrożenie — Vercel (`vercel.json`)

Aplikacja jest wdrażana jako **jeden projekt Vercel** obsługujący dwa buildy:

- `apps/web` → build `@vercel/next` (strony Next.js).
- `apps/api` → build `@vercel/node` (Fastify jako funkcja serverless, `maxLambdaSize: 50mb`).

### Routing

| Wzorzec ścieżki | Cel |
|---|---|
| `/api/(.*)` | `apps/api/dist/index.js` |
| `/webhook/(.*)` | `apps/api/dist/index.js` |
| `/cron/(.*)` | `apps/api/dist/index.js` |
| `/(.*)` (reszta) | `apps/web` |

Backend jest eksportowany jako handler serverless zgodny z Vercel (`export default async function handler(req, res)` w `apps/api/src/index.ts`), oprócz standardowego `fastify.listen` używanego lokalnie.

### CRON

```json
"crons": [{ "path": "/cron/run", "schedule": "*/5 * * * *" }]
```

Vercel wywołuje `POST /cron/run` co 5 minut — uruchamia `runScheduledTasks()` (czyszczenie wygasłych blokad slotów, wysyłka przypomnień 24h/2h). W produkcji endpoint wymaga `Authorization: Bearer <CRON_SECRET>` — patrz [[Zmienne-srodowiskowe]] i [[Warstwa-serwisow-i-middleware]].

### CORS w produkcji

Dozwolone origin: domeny pasujące do `*.vercel.app` oraz `*.slotbot.app` (`apps/api/src/index.ts`).

## Webhook Facebooka po wdrożeniu

Po wdrożeniu na docelową domenę należy w panelu Meta for Developers ustawić URL webhooka na `https://<domena>/webhook/messenger` oraz token weryfikacyjny zgodny z `FB_VERIFY_TOKEN`. Szczegóły integracji: [[Integracja-Facebook-Messenger]].
