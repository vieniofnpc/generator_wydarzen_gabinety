---
tags: [backend, api, fastify]
---

# Endpointy API

Wszystkie endpointy poza `/health`, `/webhook/*` i `/cron/*` znajdują się pod prefiksem `/api/v1`. Trasy chronione autentykacją wymagają nagłówka `Authorization: Bearer <supabase_jwt>` (patrz [[Bezpieczenstwo-danych-RLS]]).

Zobacz też: [[Warstwa-serwisow-i-middleware]], [[Struktura-aplikacji-web]], [[Platnosci-online-Paymove]]

Format odpowiedzi: `{ success: true, data: ... }` lub `{ success: false, error: { code, message, details? } }`.

## `/health` (bez auth)

- `GET /health` — status serwera.

## `/api/v1/auth` (bez auth)

| Metoda | Ścieżka | Opis |
|---|---|---|
| POST | `/register` | Rejestracja nowej właścicielki + utworzenie tenanta. Wysyła e-mail weryfikacyjny (Supabase Auth `signUp`). |
| POST | `/login` | Logowanie, zwraca sesję (`access_token`, `refresh_token`) + dane tenanta. |
| POST | `/refresh` | Odświeżenie sesji na podstawie `refresh_token`. |
| POST | `/logout` | Wylogowanie (unieważnienie tokenu). |
| POST | `/forgot-password` | Wysyłka linku resetu hasła. Zawsze zwraca sukces (ochrona przed enumeracją e-maili). |

## `/api/v1/tenant` (wymaga auth)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/` | Dane własnego tenanta (bez `fb_access_token`, z flagą `fb_connected`). |
| PATCH | `/` | Aktualizacja danych salonu (`name`, `address`, `phone`, `google_maps_link`, `is_test_mode`). `phone` to polski numer telefonu (walidowany `isValidPolishPhone`), pusty ciąg go czyści; bot podaje go klientkom, gdy nie ma wolnych terminów. |
| PATCH | `/notifications` | Aktualizacja ustawień powiadomień (`confirmation`, `reminder24h`, `reminder2h`, `postVisit`). |
| PATCH | `/scheduling` | Aktualizacja ustawień grafiku (`generationHorizonWeeks`, 1–26, domyślnie 8) — jak daleko w przód CRON auto-generuje sloty z `schedule_templates`. |
| PATCH | `/payments` | Ustawienia płatności online (`enabled`, `iban`, `holderName`). IBAN jest normalizowany (bez spacji, wielkie litery) i musi mieć postać `PL` + 26 cyfr; włączenie (`enabled: true`) wymaga IBAN-u, właściciela konta i skonfigurowanego Paymove na serwerze (`400 VALIDATION_ERROR` w przeciwnym razie). Szczegóły: [[Platnosci-online-Paymove]]. |
| POST | `/facebook/connect` | Podłączenie strony FB: wymiana tokenu na długożyjący, pobranie tokenu strony, zapis (szyfrowany), konfiguracja profilu Messenger (Get Started + menu) i subskrypcja webhooka. |
| POST | `/facebook/disconnect` | Odłączenie strony FB (czyści `fb_page_id`, `fb_access_token`). |

## `/api/v1/services` (wymaga auth) — zabiegi

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?filter=active\|deleted\|all` | Lista zabiegów (domyślnie `all`; obsługuje też legacy `?active_only=true`). |
| GET | `/:id` | Pojedynczy zabieg. |
| POST | `/` | Utworzenie zabiegu (`name`, `duration_min` 5–480, `buffer_min?` 0–240 — przerwa po zabiegu, `prep_notes?` do 1000 znaków — informacje dla klientki przed zabiegiem (puste → `NULL`), `price?`, `show_price?`). |
| PATCH | `/:id` | Aktualizacja zabiegu (te same pola co przy tworzeniu, w tym `prep_notes`). |
| DELETE | `/:id` | Soft-delete (`active = false`). Blokowane, jeśli istnieją przyszłe potwierdzone rezerwacje (`HAS_BOOKINGS`). |
| POST | `/:id/restore` | Przywrócenie soft-deleted zabiegu. |
| DELETE | `/:id/permanent` | Trwałe usunięcie (`deleted_at`), wymaga wcześniejszego soft-delete. |

## `/api/v1/staff` (wymaga auth) — pracownicy

Dodane wraz z funkcją multi-pracownik (migracja 005, 2026-07-20).

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?filter=active\|deleted\|all&service_id` | Lista pracownic (domyślnie `all`); `service_id` filtruje do pracownic przypisanych do danej usługi (`staff_services`). |
| GET | `/:id` | Pojedyncza pracownica. |
| POST | `/` | Utworzenie pracownicy (`name`, `service_ids?` — zabiegi przypisane od razu; nieznane id → `SERVICE_NOT_FOUND`). Lista (`GET /`) zwraca przy pracownicach także przypisane zabiegi. |
| PATCH | `/:id` | Aktualizacja (`name?`, `active?`). |
| DELETE | `/:id` | Soft-delete (`active = false`). Blokowane, jeśli istnieją przyszłe potwierdzone rezerwacje przypisane do tej pracownicy (`HAS_BOOKINGS`). |
| POST | `/:id/restore` | Przywrócenie soft-deleted pracownicy. |
| DELETE | `/:id/permanent` | Trwałe usunięcie (`deleted_at`), wymaga wcześniejszego soft-delete. |
| GET | `/:id/services` | Lista `service_id` przypisanych tej pracownicy. |
| PATCH | `/:id/services` | Zastępuje cały zestaw przypisań (`service_ids: string[]`) — delete-then-insert, bez transakcji SQL (spójne z resztą kodu). Waliduje, że wszystkie `service_ids` należą do tego tenanta. |

## `/api/v1/slots` (wymaga auth) — terminy

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?service_id&staff_id&date_from&date_to&status` | Lista terminów z filtrami, z dołączonym zabiegiem i pracownicą. Wolne terminy kolidujące z rezerwacją tej samej pracownicy (razem z przerwą po zabiegu) mają `blocked: true` — panel oznacza je jako „Zasłonięty”, klientki ich nie widzą. |
| GET | `/:id` | Pojedynczy termin. |
| POST | `/` | Utworzenie pojedynczego slotu. Wymaga `staff_id` (walidowane jako przypisana do `service_id` przez `staff_services` — inaczej `STAFF_NOT_QUALIFIED`). |
| POST | `/bulk` | Masowe tworzenie slotów: `service_id`, `staff_id` (wymagany, walidowany jak wyżej), `date` (YYYY-MM-DD), `start_time`/`end_time` (HH:MM), `interval_min?`. Generuje sloty co `interval_min` (domyślnie = czas trwania zabiegu). |
| DELETE | `/:id` | Usunięcie slotu (blokowane dla statusu `CONFIRMED` — `SLOT_CONFIRMED`). |

## `/api/v1/schedule-templates` (wymaga auth) — cykliczne szablony grafiku

Dodane wraz z funkcją cyklicznych szablonów grafiku (migracja 007, 2026-08-03). Analogiczny CRUD/soft-delete jak `/staff`.

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?filter=active\|deleted\|all&service_id&staff_id` | Lista szablonów (domyślnie `all`), z dołączoną nazwą usługi i pracownicy. |
| GET | `/:id` | Pojedynczy szablon. |
| POST | `/` | Utworzenie szablonu (`service_id`, `staff_id`, `days_of_week` — tablica 1–7 dni (0–6), dla każdego dnia powstaje osobny szablon; `start_time`/`end_time` HH:MM, `interval_min?`, `horizon_weeks?` 1–26, `end_date?` YYYY-MM-DD). Waliduje usługę i kwalifikację pracownicy (`STAFF_NOT_QUALIFIED`) jak `/slots/bulk`. **Od razu synchronicznie generuje sloty** i zwraca `template` (pierwszy), `templates` (wszystkie) oraz `generated: N`. |
| PATCH | `/:id` | Aktualizacja (m.in. `horizon_weeks`, `end_date`; `null` czyści); ponownie generuje sloty dla horyzontu (jeśli szablon jest aktywny), zwraca `generated: N`. |
| DELETE | `/:id` | Soft-delete (`active = false`) — zatrzymuje przyszłe generowanie, **nie kasuje** już wygenerowanych slotów. |
| POST | `/:id/restore` | Przywrócenie soft-deleted szablonu. |
| DELETE | `/:id/permanent` | Trwałe usunięcie, wymaga wcześniejszego soft-delete. |

## `/api/v1/schedule-exceptions` (wymaga auth) — wyjątki (urlopy, dni wolne)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/` | Lista wyjątków, z dołączoną nazwą pracownicy. |
| POST | `/` | Utworzenie wyjątku (`staff_id?` — brak/`null` = cały salon, `date_from`, `date_to`, `reason?`). Blokowane (`HAS_CONFIRMED_BOOKINGS`), jeśli w zakresie są już potwierdzone wizyty; w przeciwnym razie kasuje istniejące wolne (`FREE`) sloty w zakresie. |
| DELETE | `/:id` | Usunięcie wyjątku (twarde — brak soft-delete, wpis jest tani do odtworzenia). |

Logika generowania i wyjątków: [[Warstwa-serwisow-i-middleware]].

## `/api/v1/bookings` (wymaga auth) — rezerwacje

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?status&date_from&date_to&customer_id` | Lista rezerwacji z filtrami. `status` to jeden status lub lista po przecinku (`CONFIRMED,COMPLETED,NO_SHOW`); statusy: `CONFIRMED`, `COMPLETED`, `NO_SHOW`, `CANCELLED`. Każda rezerwacja ma `customer_no_shows` (ile razy ta klientka się nie stawiła) oraz pola płatności online (`payment_status`: `NONE`/`PENDING`/`PAID`/`FAILED`, `payment_amount_grosze`, `payment_paid_at`). |
| GET | `/today` | Rezerwacje na dziś. |
| GET | `/stats` | Statystyki (dzień/tydzień/miesiąc: liczba rezerwacji, zrealizowane, anulowane, nieobecności `no_show`). |
| GET | `/:id` | Pojedyncza rezerwacja. |
| POST | `/:id/cancel` | Anulowanie rezerwacji przez salon (`notify_customer?`, `reason?`) — zwalnia slot, opcjonalnie wysyła powiadomienie Messenger: w oknie 24 h wiadomość `UPDATE`, poza oknem szablon Utility (patrz [[Integracja-Facebook-Messenger]]). Pole `customer_notified` jest `true` tylko, gdy wiadomość faktycznie wyszła. Odwołać można tylko rezerwację `CONFIRMED` (odbytą lub oznaczoną jako nieobecność — `NOT_CANCELLABLE`). |
| POST | `/:id/no-show` | Oznacza, że klientka się nie stawiła (`NO_SHOW`). Dozwolone dopiero po rozpoczęciu wizyty (`VISIT_NOT_STARTED`), z `CONFIRMED` lub `COMPLETED`; loguje `BOOKING_NO_SHOW`. Błędy: `ALREADY_NO_SHOW`, `INVALID_STATUS` (np. odwołana), `NOT_FOUND`. |
| DELETE | `/:id/no-show` | Cofa oznaczenie nieobecności — rezerwacja wraca do `COMPLETED` (`NOT_NO_SHOW`, jeśli nie była oznaczona); loguje `BOOKING_NO_SHOW_REVERTED`. |

## `/api/v1/customers` (wymaga auth) — profil klientki

Notatki i tagi widzi tylko salon. Identyfikatory w ścieżce walidowane jako UUID (`VALIDATION_ERROR`); obce lub nieistniejące zasoby dają `404 NOT_FOUND`.

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?search` | Lista klientek: `first_name`, `phone`, `tags` (nazwy), `stats` (`completed`, `no_shows`, `cancelled`, `upcoming`) i `last_visit_at` (ostatnia nieodwołana wizyta). `search` dopasowuje imię (bez względu na wielkość liter) lub cyfry telefonu. Odpowiedź: `{ customers }`. |
| GET | `/tags` | Tagi już użyte w salonie, od najczęstszych (podpowiedzi). Odpowiedź: `{ tags }`. |
| GET | `/:id` | Profil: `customer`, `notes` (najnowsze pierwsze), `tags`, `stats` i `bookings` (historia z usługą i pracownicą, od najnowszej). |
| POST | `/:id/notes` | Dodaje notatkę (`body`, 1–2000 znaków); `201` z `{ note }`. |
| DELETE | `/:id/notes/:noteId` | Usuwa notatkę. |
| POST | `/:id/tags` | Dodaje tag (`name`, 1–30 znaków, białe znaki ściśnięte). Istniejący tag o tej samej nazwie (bez względu na wielkość liter) jest zwracany bez duplikatu; `TOO_MANY_TAGS` powyżej 10 tagów. `201` z `{ tag }`. |
| DELETE | `/:id/tags/:tagId` | Usuwa tag. |
| DELETE | `/:id` | Usuwa klientkę (RODO, patrz [[Bezpieczenstwo-danych-RLS]]): anuluje jej aktywne rezerwacje, zwalnia sloty, kasuje profil. Bez powiadomienia klientki. |

Nieobecność oznacza się istniejącymi endpointami `POST` / `DELETE /bookings/:id/no-show`. Logika: `customer.service.ts` ([[Warstwa-serwisow-i-middleware]]).

## `/api/v1/waitlist` (wymaga auth) — lista oczekujących

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/?status` | Wpisy listy oczekujących salonu (do 200, najnowsze pierwsze), opcjonalnie filtr `status` (`WAITING`, `NOTIFIED`, `EXPIRED`, `CANCELLED`, `CONTACTED`). Każdy wpis ma klientkę (`first_name`, `phone`, `last_message_at`), zabieg, pracownicę i `window_expires_at` (koniec okna 24 h, w którym bot może jeszcze do niej pisać). Odpowiedź: `{ entries }`. |
| PATCH | `/:id` | Ręczna zmiana statusu wpisu: `status` = `CONTACTED` albo `CANCELLED` (dozwolona z `WAITING`, `NOTIFIED`, `EXPIRED`). `404`, gdy wpis nie istnieje lub jest już zamknięty. |

Zapisem klientek zajmuje się bot (payload `WAITLIST_JOIN_<id>`), a powiadomieniami cron; logika: `waitlist.service.ts` ([[Warstwa-serwisow-i-middleware]]).

## `/api/v1/dashboard` (wymaga auth)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/` | Zagregowane dane: statystyki rezerwacji, dzisiejsze wizyty (posortowane wg godziny), liczba aktywnych zabiegów. |
| GET | `/calendar?date_from&date_to` | Sloty w formacie wydarzeń kalendarza (domyślnie bieżący tydzień), z kolorem wg statusu (`CONFIRMED`=zielony, `LOCKED`=bursztynowy, `FREE`=szary), oraz `staff_id`/`staff_name` (jeśli przypisano pracownicę). |

## `/api/v1/posts` (wymaga auth) — generator postów FB

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/templates` | Aktywne szablony postów (kanał `facebook`). |
| POST | `/generate` | Generuje/aktualizuje post na podstawie `template_id`, `service_id`, `date`, `slot_ids[]`. |
| PATCH | `/:id/status` | Zmiana statusu posta (`draft` → `copied`, ustawia `copied_at`). |
| GET | `/?service_id&date&status` | Lista wygenerowanych postów z filtrami. |

Szczegóły logiki generowania: [[Generator-postow-facebook]].

## `/webhook` (bez standardowej auth — walidacja podpisu FB / Paymove)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/webhook/messenger` | Weryfikacja webhooka przez Facebook (`hub.mode`, `hub.verify_token`, `hub.challenge`). |
| POST | `/webhook/messenger` | Odbiór zdarzeń Messenger (wiadomości, postbacki, quick reply, optin, komentarze). Wymaga poprawnego `x-hub-signature-256`. Zdarzenia przetwarza przed odpowiedzią `EVENT_RECEIVED` (serverless może zamrozić funkcję po wysłaniu odpowiedzi). |

| POST | `/webhook/paymove` | Zdarzenia płatności Paymove (webhook typu `TRANSACTION`). Wymaga poprawnego nagłówka `X-Paymove-Signature` (HMAC-SHA256, okno 300 s); `COMPLETED` oznacza rezerwację jako opłaconą, `CANCELED`/`ERROR` jako nieopłaconą. Odpowiada `200`; `401` zły podpis, `400` brak konfiguracji, `500` błąd przetwarzania (Paymove ponowi). Szczegóły: [[Platnosci-online-Paymove]]. |

Szczegóły: [[Integracja-Facebook-Messenger]].

## `/cron` — zadania cykliczne

| Metoda | Ścieżka | Opis |
|---|---|---|
| POST | `/cron/run` | Uruchamia zadania: czyszczenie wygasłych blokad, wysyłka przypomnień 24h/2h, dogenerowanie slotów z cyklicznych szablonów grafiku (rolling horizon), rozstrzyganie nieopłaconych płatności online (wynik jako `payments: { paid, failed }`). W produkcji wymaga `Authorization: Bearer <CRON_SECRET>`. Wywoływane przez Vercel Cron co 5 minut. |
| GET | `/cron/health` | Health check dla crona. |

Szczegóły: [[Uruchomienie-i-wdrozenie]].
