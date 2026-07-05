---
tags: [architektura, stack, monorepo]
---

# Stack technologiczny i struktura repozytorium

Zobacz też: [[Przeglad-systemu]], [[Uruchomienie-i-wdrozenie]]

## Monorepo (pnpm workspaces)

```
generator_wydarzen_gabinety/
├── apps/
│   ├── api/            # Fastify backend (port 3001)
│   └── web/             # Next.js 14 frontend (port 3000)
├── packages/
│   └── shared/          # Wspólne typy TS i utilsy (@slotbot/shared)
├── supabase/
│   └── migrations/       # Migracje SQL (schema, RLS, seed danych)
└── vercel.json           # Konfiguracja routingu i CRON na Vercel
```

Menedżer pakietów: **pnpm** (>= 8.0.0), Node **v20+** (patrz `.nvmrc`).

## Backend — `apps/api`

| Warstwa | Technologia |
|---|---|
| Framework HTTP | Fastify 4 |
| Walidacja | Zod |
| Baza danych | Supabase (PostgreSQL) — klient `@supabase/supabase-js` |
| Bezpieczeństwo | `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit` |
| Szyfrowanie | AES-256-GCM (natywny moduł `crypto`) — do tokenów FB |
| Integracja | Facebook Graph API (fetch, bez SDK) |
| Data/czas | `dayjs` z lokalizacją `pl` (używane w generatorze postów) |

Struktura katalogów `apps/api/src/`:

```
config/env.ts          # Walidacja zmiennych środowiskowych (Zod)
lib/
  supabase.ts           # Klienci Supabase (admin/anon/user-scoped)
  facebook.ts            # Klient Graph API (Send API, OAuth, webhook subskrypcja)
  crypto.ts               # Szyfrowanie/deszyfrowanie tokenów FB (AES-256-GCM)
middleware/
  auth.ts                 # Weryfikacja JWT Supabase, wyciąganie tenant_id
  webhook.ts               # Walidacja podpisu webhooka FB (HMAC SHA-256), idempotencja
routes/                   # Definicje endpointów Fastify (patrz [[API-endpointy]])
services/                 # Logika biznesowa (patrz [[Warstwa-serwisow-i-middleware]])
index.ts                  # Bootstrap serwera Fastify, rejestracja pluginów i tras
```

## Frontend — `apps/web`

| Warstwa | Technologia |
|---|---|
| Framework | Next.js 14 (App Router) |
| UI Kit | Mantine 7 (core, hooks, form, notifications, dates) |
| Stan serwerowy | TanStack React Query 5 |
| Stan klienta | Zustand (z `persist` middleware — tylko motyw kolorystyczny) |
| Auth klienta | `@supabase/supabase-js` + `@supabase/ssr` |
| Ikony | `@tabler/icons-react` |
| Kalendarz | `react-big-calendar` |

Struktura katalogów `apps/web/src/`:

```
app/
  auth/{login,register,callback}/    # Logowanie, rejestracja, callback OAuth
  dashboard/{page,calendar}          # Panel główny + widok kalendarza
  bookings/                          # Lista rezerwacji
  services/                          # Katalog zabiegów
  slots/                             # Zarządzanie terminami
  settings/                          # Ustawienia salonu, integracja FB
  page.tsx                          # Strona główna (landing / redirect do dashboardu)
components/
  layout/{AppShell,MobileNav}.tsx    # Layout panelu (nawigacja, header)
  marketing/                         # Komponenty landing page'a
hooks/
  useFacebookSDK.ts                  # Ładowanie FB JS SDK, logowanie, pobieranie stron
lib/
  api.ts                             # Typowany klient REST (fetch + JWT z Supabase)
  store.ts                           # Zustand store (motyw, sesja, sidebar)
  supabase.ts                        # Klient Supabase (przeglądarka)
  theme.ts                           # Konfiguracja motywu Mantine
```

## Pakiet współdzielony — `packages/shared`

Eksportowany jako `@slotbot/shared`, zawiera:

- **`types/database.ts`** — typy tabel bazy danych (Tenant, Service, Slot, Booking, Customer, ActivityLog, PostTemplate, GeneratedPost) + typy wejściowe (Create/Update Input).
- **`types/messenger.ts`** — typy zdarzeń webhooka Messenger, payloadów bota, Send API.
- **`types/api.ts`** — typy request/response dla endpointów REST.
- **`utils/constants.ts`** — stałe biznesowe (limity, timeouty, domyślne ustawienia tenanta, tabela dozwolonych przejść stanów).
- **`utils/validation.ts`** — walidatory (format daty/czasu, UUID, telefon PL, przejścia stanów).
- **`utils/dates.ts`** — formatowanie dat po polsku, generowanie linków do kalendarza (Google/iCal).

## Konwencje kodu

- TypeScript strict mode.
- `camelCase` w kodzie, `snake_case` w bazie danych.
- Odpowiedzi API w formacie `{ success: true, data: ... }` lub `{ success: false, error: { code, message } }`.
- Wszystkie wejścia API walidowane przez schematy Zod.
- Typy współdzielone importowane z `@slotbot/shared`.
