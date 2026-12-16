---
tags: [baza-danych, bezpieczenstwo, rls, multi-tenant]
---

# Row-Level Security i izolacja tenantów

Zobacz też: [[Schemat-bazy-danych]], [[Warstwa-serwisow-i-middleware]]

## Zasada wielodostępności (multi-tenancy)

Każda tabela domenowa zawiera kolumnę `tenant_id`. Izolacja danych między salonami jest wymuszana na dwóch poziomach:

1. **Row-Level Security (RLS) w Supabase** — polityki SQL ograniczające wiersze widoczne dla danego `auth.uid()`.
2. **Filtrowanie w warstwie serwisów backendu** (`apps/api/src/services/*`) — każda funkcja przyjmuje `tenantId` jako pierwszy argument i dokłada `.eq('tenant_id', tenantId)` do zapytań Supabase.

RLS jest włączone na: `tenants`, `users`, `customers`, `services`, `slots`, `bookings`, `customer_state`, `activity_log`, `generated_posts`, (od migracji 005) `staff`, `staff_services`, (od migracji 007) `schedule_templates`, `schedule_exceptions`, (od migracji 009) `waitlist_entries` (polityka „Users can manage own tenant waitlist”), (od migracji 018) `customer_notes` i `customer_tags` (polityki „Users can manage own tenant customer_notes” / „…customer_tags”, wzorzec po `tenant_id`) oraz (od migracji 008) `post_templates` (globalne, odczyt dla zalogowanych, zapis tylko przez klucz serwisowy) i `processed_webhook_events` (bez polityk, dostęp wyłącznie przez klucz serwisowy).

## Wzorzec polityk RLS

Standardowy wzorzec (np. dla `services`, `slots`, `bookings`, `customers`, `customer_state`, `staff`, `schedule_templates`, `schedule_exceptions`):

```sql
CREATE POLICY "Users can manage own tenant X"
  ON X FOR ALL
  USING (tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid()));
```

Tabela `tenants` ma osobne polityki SELECT/UPDATE (użytkownik widzi/edytuje tylko swój tenant), `users` ma politykę SELECT ograniczoną do własnego rekordu (`id = auth.uid()`), `activity_log` ma politykę tylko SELECT (log jest zapisywany przez backend z uprawnieniami serwisowymi, nie bezpośrednio przez klienta).

`staff_services` nie ma własnej kolumny `tenant_id` (czysta tabela łącząca), więc jej polityka RLS idzie przez pod-select po `staff.tenant_id`:

```sql
CREATE POLICY "Users can manage own tenant staff_services"
  ON staff_services FOR ALL
  USING (
    staff_id IN (
      SELECT id FROM staff WHERE tenant_id IN (SELECT tenant_id FROM users WHERE id = auth.uid())
    )
  );
```

## Dwa klienci Supabase w backendzie

Zdefiniowane w `apps/api/src/lib/supabase.ts`:

- **`supabaseAdmin`** — klucz `service_role`, **omija RLS**. Używany przez całą warstwę serwisów backendu (`services/*.service.ts`), ponieważ backend sam odpowiada za filtrowanie po `tenant_id` (patrz `middleware/auth.ts`).
- **`supabase`** — klucz `anon`, respektuje RLS. Używany do operacji auth (`signUp`, `signInWithPassword`, `resetPasswordForEmail`).
- **`createUserClient(accessToken)`** — tworzy klienta z JWT konkretnego użytkownika (do ewentualnych zapytań w kontekście RLS).

> Ponieważ backend używa głównie `supabaseAdmin`, **RLS jest drugą linią obrony** — właściwa izolacja tenantów zależy przede wszystkim od poprawnego przekazywania `tenantId` w każdej funkcji serwisowej (patrz `getTenantId(request)` w `middleware/auth.ts`).

## Uwierzytelnianie żądań API

`middleware/auth.ts::requireAuth`:

1. Odczytuje nagłówek `Authorization: Bearer <jwt>`.
2. Weryfikuje token przez `supabaseAdmin.auth.getUser(token)`.
3. Pobiera `tenant_id` powiązany z `user.id` z tabeli `users`.
4. Dołącza `userId` i `tenantId` do obiektu żądania (`AuthenticatedRequest`).

Wszystkie chronione trasy rejestrują ten middleware jako `preHandler` na poziomie pluginu tras (np. `fastify.addHook('preHandler', requireAuth)` w `tenant.routes.ts`, `services.routes.ts`, itd.).

## Szyfrowanie tokenów Facebooka

`lib/crypto.ts` — AES-256-GCM, klucz z `ENCRYPTION_KEY` (32 znaki, walidowany w `config/env.ts`).

- `encrypt(text)` → zwraca `iv:authTag:encryptedData` (base64, oddzielone dwukropkami).
- `decrypt(encryptedText)` → odwraca operację, weryfikując `authTag`.

Token `fb_access_token` jest **zawsze** szyfrowany przed zapisem (`tenant.service.ts::connectFacebookPage`) i deszyfrowany przy odczycie (`getTenant`, `getTenantByPageId`). Jeśli deszyfrowanie się nie powiedzie (np. zmiana klucza), token jest traktowany jako `null` zamiast rzucać wyjątek.

## Walidacja webhooka Facebooka

`middleware/webhook.ts::validateFacebookSignature`:

- Sprawdza nagłówek `x-hub-signature-256` względem HMAC-SHA256 liczonego z surowego body i `FB_APP_SECRET`.
- Porównanie stałoczasowe (`crypto.timingSafeEqual`), żeby uniknąć timing attack.
- Endpoint webhooka jest jedynym, który wymaga dostępu do **surowego body** żądania — obsłużone przez customowy content-type parser w `app.ts` (zapisuje `rawBody` na żądaniu przed parsowaniem JSON). Z tego samego `rawBody` korzysta webhook Paymove.

Dodatkowo idempotencja: `claimWebhookEvent` atomowo wstawia klucz zdarzenia do tabeli `processed_webhook_events` (unikalny `event_id`; naruszenie unikalności = duplikat z retry Facebooka, zdarzenie jest pomijane). Stan jest w bazie, więc deduplikacja działa między instancjami serverless; wpisy starsze niż 2 dni czyści cron.

## Walidacja webhooka Paymove

`POST /webhook/paymove` weryfikuje podpis w samym handlerze (`lib/paymove.ts::verifyWebhookSignature`): nagłówek `X-Paymove-Signature` (`t=<unix>,v1=<base64>`), HMAC-SHA256 z `"{t}.{surowe body}"` i `PAYMOVE_WEBHOOK_SECRET`, porównanie `timingSafeEqual`, odrzucenie zdarzeń starszych niż 300 s (ochrona przed powtórzeniem). Przekierowanie klientki z powrotem do czatu nie jest dowodem płatności; tylko zweryfikowany webhook (lub odpytanie statusu przez cron) zmienia `payment_status`. Szczegóły: [[Platnosci-online-Paymove]].

## Nagłówki bezpieczeństwa i rate limiting

- `@fastify/helmet` — nagłówki bezpieczeństwa (CSP wyłączone w dev).
- `@fastify/cors` — w dev dozwolone `localhost:3000/3001`, w produkcji tylko domeny `*.vercel.app` i `*.slotbot.app`.
- `@fastify/rate-limit` — 100 żądań/minutę, z wyjątkiem ścieżek `/webhook/*` (Facebook robi retry, nie powinien być limitowany).
- Endpoint `/cron/run` w produkcji wymaga nagłówka `Authorization: Bearer <CRON_SECRET>`.

## RODO / usuwanie danych klientki

`customer.service.ts::deleteCustomer` — realizuje prawo do usunięcia danych:
1. Anuluje wszystkie aktywne rezerwacje klientki i zwalnia powiązane sloty.
2. Usuwa rekord `customer_state`.
3. Anonimizuje wpisy `activity_log` (czyści `customer_id` i `details`, ustawia `{ anonymized: true }`).
4. Usuwa rekord `customers`; kaskadowo znikają jej rezerwacje, wpisy listy oczekujących oraz notatki i tagi profilu (`customer_notes`, `customer_tags`, `ON DELETE CASCADE`).

Z panelu wywołuje to `DELETE /api/v1/customers/:id` (przycisk „Usuń profil klientki” z potwierdzeniem). Klientka nie dostaje wiadomości o odwołaniu jej nadchodzących wizyt.

Notatki profilu to zwykły tekst widoczny dla każdego z dostępem do panelu; nie ma osobnych zabezpieczeń dla danych wrażliwych (np. alergii).

Retencja logów aktywności: `activity.service.ts::cleanupOldLogs` usuwa wpisy starsze niż `DATA_RETENTION_MONTHS` (domyślnie 12 miesięcy).
