---
tags: [konfiguracja, env, srodowisko]
---

# Zmienne środowiskowe

Zobacz też: [[Uruchomienie-i-wdrozenie]], [[Bezpieczenstwo-danych-RLS]]

## Backend — `apps/api/.env` (walidowane w `src/config/env.ts` przez Zod)

| Zmienna | Wymagana | Opis |
|---|---|---|
| `PORT` | nie (domyślnie `3001`) | Port serwera Fastify |
| `HOST` | nie (domyślnie `0.0.0.0`) | Adres nasłuchu |
| `NODE_ENV` | nie (domyślnie `development`) | `development` / `production` / `test` |
| `WEB_URL` | produkcja: tak (`https://slotbot.pl`) | Źródło dozwolonego origin w CORS oraz `emailRedirectTo` przy rejestracji |
| `SUPABASE_URL` | tak | URL projektu Supabase |
| `SUPABASE_ANON_KEY` | tak | Klucz anonimowy (respektuje RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | tak | Klucz serwisowy (omija RLS) — używany przez większość serwisów backendu |
| `FB_APP_ID` | tak | ID aplikacji Facebook |
| `FB_APP_SECRET` | tak | Sekret aplikacji — do walidacji podpisu webhooka i wymiany tokenów |
| `FB_VERIFY_TOKEN` | tak | Token weryfikacji webhooka (ustawiany też w panelu Meta for Developers) |
| `ENCRYPTION_KEY` | tak, dokładnie 32 znaki | Klucz AES-256-GCM do szyfrowania tokenów FB w bazie |
| `CRON_SECRET` | tak w produkcji (min. 16 znaków; walidowany w schemacie Zod) | Chroni `/cron/run` przed nieautoryzowanym wywołaniem |
| `PAYMOVE_API_KEY` | nie (płatności online działają tylko z całym zestawem `PAYMOVE_*`) | Klucz API Paymove (nagłówek `X-API-KEY`): `sk_test_…` w sandboxie, `sk_live_…` na produkcji. Tylko po stronie serwera |
| `PAYMOVE_PRODUCT_ID` | j.w. | UUID produktu Paymove (`CHECKOUT`) z tego samego środowiska co klucz |
| `PAYMOVE_WEBHOOK_SECRET` | j.w. | Sekret podpisu webhooka (`whsec_…`, razem z prefiksem), zwracany przy rejestracji webhooka |
| `PAYMOVE_ENV` | nie (domyślnie `sandbox`) | `sandbox` / `production` — wybiera adres bramki Paymove |

Brak dowolnej z wymaganych zmiennych powoduje wypisanie błędów walidacji i **zatrzymanie procesu** (`process.exit(1)`) przy starcie.

Zmienne `PAYMOVE_*` są opcjonalne: bez kompletu (`PAYMOVE_API_KEY`, `PAYMOVE_PRODUCT_ID`, `PAYMOVE_WEBHOOK_SECRET`) płatności online są wyłączone, a bot działa jak dotąd. Na Vercelu ustawia się je w projekcie `slotbot-api` (nie w `slotbot-web`) i działają dopiero od kolejnego deployu. Sandbox i produkcja Paymove mają osobne klucze, produkty i webhooki. Procedura konfiguracji: [[Platnosci-online-Paymove]].

## Frontend — `apps/web/.env`

| Zmienna | Opis |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL projektu Supabase (publiczny) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Klucz anonimowy Supabase (publiczny) |
| `NEXT_PUBLIC_API_URL` | Bazowy URL backendu API (np. `http://localhost:3001` lokalnie) |
| `NEXT_PUBLIC_FB_APP_ID` | ID aplikacji Facebook — do inicjalizacji JS SDK po stronie klienta |

> Wszystkie zmienne `NEXT_PUBLIC_*` trafiają do buildu klienckiego i są **publicznie widoczne w przeglądarce** — nigdy nie umieszczać tam sekretów (app secret, klucz serwisowy).

## Pliki wzorcowe

Repozytorium zawiera `apps/api/.env.example` i `apps/web/.env.example` — kopiować do `.env` i uzupełnić wartościami ze swojego środowiska Supabase / Meta for Developers.
