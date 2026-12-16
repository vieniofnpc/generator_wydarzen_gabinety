# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SlotBot is a multi-tenant SaaS application for beauty salons/clinics (Polish: "gabinety") that automates service reservations through Facebook Messenger. Customers book appointments entirely through Messenger without creating accounts.

## Commands

```bash
# Development (run from root)
pnpm dev              # Run both web + api in parallel
pnpm dev:api          # API only (Fastify on port 3001)
pnpm dev:web          # Web only (Next.js on port 3000)

# Build & Quality
pnpm build            # Build all apps
pnpm typecheck        # TypeScript check across monorepo
pnpm lint             # Lint all
pnpm test             # Run Vitest tests

# Single test file
pnpm --filter api test src/services/booking.service.test.ts
```

## Architecture

### Monorepo Structure (pnpm workspaces)

- **apps/api** - Fastify backend (port 3001)
- **apps/web** - Next.js 14 frontend (port 3000)
- **packages/shared** - Shared TypeScript types and utilities

### Key Patterns

**Multi-tenancy**: Row-Level Security (RLS) in Supabase ensures tenant isolation. Every database query is scoped to the authenticated user's tenant.

**Messenger Bot Flow**: State machine in `apps/api/src/services/bot-state.service.ts`. States: `NEW` → `WELCOME` → `SELECT_SERVICE` → `SELECT_SLOT` → `CONFIRMATION` → `BOOKED`. No NLP - purely button/postback driven.

**Slot Booking**: Services have durations. Slots represent time windows with statuses: `FREE` → `LOCKED` (temporary hold during booking) → `CONFIRMED`.

**Post Generation**: Template-based Facebook posts with 3 styles (`neutral`, `sales`, `short`). Templates stored in `post_templates` table, generated posts in `generated_posts`.

### API Routes

```
/api/v1/{auth,tenant,services,slots,bookings,dashboard,posts}
/webhook/messenger     # Facebook webhook (GET=verify, POST=events)
/cron/run              # Scheduled tasks (5-min intervals via Vercel)
```

### Frontend Pages

App Router structure in `apps/web/src/app/`:
- `/auth/*` - Login, register, OAuth callback
- `/dashboard` - Analytics overview
- `/slots` - Slot management & generation
- `/services` - Service catalog
- `/bookings` - Customer bookings list
- `/settings` - Salon config & Facebook integration

## Tech Stack

- **API**: Fastify + Zod validation + Supabase (PostgreSQL)
- **Web**: Next.js 14 + Mantine 7 + Zustand + React Query
- **Auth**: Supabase Auth (JWT)
- **Deploy**: Vercel (serverless)
- **Node**: v20+ (see .nvmrc)
- **Package Manager**: pnpm (>= 8.0.0)

## Conventions

- TypeScript strict mode enabled
- camelCase in code, snake_case in database
- API responses: `{ success: true, data: ... }` or `{ success: false, error: ... }`
- Zod schemas validate all API inputs
- Shared types imported from `@slotbot/shared`
- Messenger bot: keep customer messages minimal (one message per step, no extra follow-up questions); the owner dislikes message overload

## Environment Variables

Required in `.env` (see `apps/api/src/config/env.ts` for full schema):
```
SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
FB_APP_ID, FB_APP_SECRET, FB_VERIFY_TOKEN
ENCRYPTION_KEY (32 chars - for token encryption)
```

@../current-state.md
