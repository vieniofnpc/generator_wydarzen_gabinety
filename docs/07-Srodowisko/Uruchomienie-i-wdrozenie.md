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

7. `007_add_schedule_templates.sql` — cykliczne szablony grafiku i wyjątki (urlopy/dni wolne).
8. `008_serverless_hardening.sql` — RLS na `post_templates`, `search_path` funkcji, tabela `processed_webhook_events` (idempotencja webhooka współdzielona między instancjami serverless), kolumna `customer_state.slot_offset` (paginacja slotów zamiast stanu w pamięci).
9. `009_waitlist_and_tenant_phone.sql` — `tenants.phone` (telefon salonu pokazywany przez bota), `customers.last_message_at` (okno 24h Messengera), tabela `waitlist_entries` (zapisy „Powiadom mnie o wolnych terminach”).
10. `010_schedule_template_horizon_weeks.sql` — `schedule_templates.horizon_weeks` (własny horyzont generowania szablonu).
11. `011_schedule_template_end_date.sql` — `schedule_templates.end_date` (opcjonalna data końcowa szablonu).
12. `012_service_buffer_min.sql` — `services.buffer_min` (przerwa po zabiegu).
13. `013_booking_completed_no_show_status.sql` — wartości `COMPLETED` i `NO_SHOW` w enumie `booking_status` oraz `BOOKING_NO_SHOW` / `BOOKING_NO_SHOW_REVERTED` w `activity_action` (osobna migracja z tego samego powodu co 006).
14. `014_backfill_completed_bookings.sql` — jednorazowo przestawia odbyte rezerwacje (`CONFIRMED` z zakończonym terminem) na `COMPLETED`.
15. `015_booking_reschedule.sql` — „Zmień termin”: wartość `BOOKING_RESCHEDULED` w `activity_action` i kolumna `customer_state.reschedule_booking_id`.
16. `016_service_prep_notes.sql` — `services.prep_notes` (informacje dla klientki przed zabiegiem).
17. `017_booking_payments.sql` — płatności online (Paymove): `bookings.payment_status` (`NONE`/`PENDING`/`PAID`/`FAILED`), `payment_amount_grosze`, `payment_hash`, `payment_started_at`, `payment_paid_at` i częściowy indeks dla płatności `PENDING`. Same kolumny z wartościami domyślnymi, bez nowych wartości enuma.

> **Kolejność wdrożenia:** migracje 013–014 trzeba zastosować **przed** wdrożeniem kodu API z tej zmiany — zapytania o status `COMPLETED` / `NO_SHOW` na bazie bez nowych wartości enuma kończą się błędem.

Szczegóły schematu: [[Schemat-bazy-danych]].

## Wdrożenie — Vercel (dwa projekty)

Monorepo jest wdrażane jako **dwa projekty Vercel** z tego samego repozytorium:

| Projekt | Root Directory | Domena | Konfiguracja |
|---|---|---|---|
| web (Next.js) | `apps/web` | `slotbot.pl` | `apps/web/vercel.json` |
| api (Fastify) | `apps/api` | `api.slotbot.pl` | `apps/api/vercel.json` |

- Oba projekty budują najpierw `@slotbot/shared` (`pnpm --filter @slotbot/shared build`). W ustawieniach projektów włączone **"Include source files outside of the Root Directory"**.
- API: aplikację buduje `apps/api/src/app.ts` (`buildApp()`); `apps/api/api/index.ts` to funkcja Vercela, do której `rewrites` kieruje cały ruch. `src/index.ts` służy tylko do pracy lokalnej (`fastify.listen`).
- Web woła API pod `NEXT_PUBLIC_API_URL=https://api.slotbot.pl`. CORS w API dopuszcza wyłącznie `WEB_URL` (`https://slotbot.pl`).
- DNS domeny `slotbot.pl` jest zarządzany przez Vercel (nameservery Vercel).

### Webhook Messengera na serverless

Zdarzenia są przetwarzane **przed** odpowiedzią `EVENT_RECEIVED` (funkcja może zostać zamrożona po wysłaniu odpowiedzi). Idempotencję zapewnia tabela `processed_webhook_events`, czyszczona przez cron (wpisy starsze niż 2 dni).

### CRON — Supabase pg_cron (plan Vercel Hobby)

Vercel Hobby dopuszcza crony tylko raz dziennie, dlatego `/cron/run` jest wywoływany co 5 minut z **Supabase `pg_cron` + `pg_net`** (POST z nagłówkiem `Authorization: Bearer <CRON_SECRET>`). Endpoint uruchamia `runScheduledTasks()` (czyszczenie blokad, przypomnienia 24h/2h, rozstrzyganie nieopłaconych płatności online, generowanie slotów z szablonów, czyszczenie idempotencji). W produkcji `CRON_SECRET` jest wymagany — brak lub zły sekret = `401`. Patrz [[Zmienne-srodowiskowe]] i [[Warstwa-serwisow-i-middleware]].

### TO DO

- [ ] Po przejściu na plan **Vercel Pro**: włączyć w Supabase Auth **Leaked Password Protection** (Auth → Providers/Password security; niedostępne na planie Hobby/Free).
- [ ] Po przejściu na plan Pro: rozważyć natywny Vercel Cron (co 5 min) zamiast `pg_cron`.
- [ ] Przejście aplikacji Facebook z trybu Development na Live (App Review).
- [ ] Dodać testy automatyczne (obecnie brak plików `*.test.ts`; `pnpm test` używa `--passWithNoTests`).

## Webhook Facebooka po wdrożeniu

Po wdrożeniu na docelową domenę należy w panelu Meta for Developers ustawić URL webhooka na `https://api.slotbot.pl/webhook/messenger` oraz token weryfikacyjny zgodny z `FB_VERIFY_TOKEN`. Szczegóły integracji: [[Integracja-Facebook-Messenger]].
