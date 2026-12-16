---
tags: [backend, platnosci, paymove, bot]
---

# Płatności online (Paymove)

Zobacz też: [[Warstwa-serwisow-i-middleware]], [[API-endpointy]], [[Maszyna-stanow-i-przeplyw-rezerwacji]], [[Zmienne-srodowiskowe]], [[Schemat-bazy-danych]]

Opcjonalna płatność z góry za wizytę, wdrożona 2026-12-16 przez bramkę Paymove (BLIK, karta, Google Pay, Apple Pay). Płatność jest **niezależna od rezerwacji**: rezerwacja powstaje zawsze (`CONFIRMED`), a płatność tylko ją uzupełnia. Płatna jest **cała cena usługi** (nie zadatek).

## Kiedy bot oferuje płatność

`payment.service.ts::isPaymentOffered` wymaga jednocześnie:

- skonfigurowanego Paymove na serwerze (`isPaymoveConfigured`: `PAYMOVE_API_KEY`, `PAYMOVE_PRODUCT_ID` i `PAYMOVE_WEBHOOK_SECRET`),
- włączonej opcji w salonie (`tenants.settings.payments.enabled`) z poprawnym IBAN-em (`PL` + 26 cyfr),
- usługi z ceną większą od zera (`getPaymentAmountGrosze`).

Brak któregokolwiek warunku = bot działa jak bez płatności. Salon włącza opcję w `/settings` (sekcja „Płatności online”), a API (`PATCH /tenant/payments`) odmawia włączenia, gdy brakuje IBAN-u, właściciela konta albo konfiguracji Paymove.

## Przebieg

1. Klientka wybiera termin (`SLOT_<id>`), slot zostaje zablokowany. Przy ofercie płatności bot zamiast od razu rezerwować wysyła `sendPaymentChoice`: „💳 Zapłać teraz” (`PAY_NOW_<slotId>`) i „🏠 Na miejscu” (`PAY_ONSITE_<slotId>`).
2. Oba przyciski tworzą rezerwację przez `handleConfirmBookingInternal` (potwierdzenie wizyty: jedna wiadomość, patrz [[Maszyna-stanow-i-przeplyw-rezerwacji]]). Wygasła blokada = „termin zajęty”, jak w zwykłym przepływie.
3. Przy „Zapłać teraz” bot dodatkowo wywołuje `startBookingPayment`: tworzy płatność w Paymove, zapisuje `payment_status = PENDING` i wysyła kartę z przyciskiem „💳 Zapłać online” (`sendPaymentLink`). Gdy Paymove zawiedzie, rezerwacja zostaje bez płatności online (`NONE`), a klientka dostaje „zapłacisz na miejscu” (`sendPaymentUnavailable`).
4. Wynik płatności trafia do klientki jako osobna, krótka wiadomość: „Płatność … przyjęta ✅” (`sendPaymentSuccess`) albo „Płatność online nie została zrealizowana … zapłacisz na miejscu” (`sendPaymentFailed`).

## Statusy płatności (`bookings.payment_status`)

`NONE` (bez płatności online) → `PENDING` → `PAID` albo `FAILED`; dodatkowo `FAILED` → `PAID`, gdy klientka zapłaci po terminie. **`PAID` jest ostateczny**: późne zdarzenie `CANCELED`/`ERROR` go nie nadpisuje. Przejścia są atomowe i idempotentne (`UPDATE … WHERE payment_status IN (…) RETURNING`), więc ponowne dostarczenie webhooka nie wysyła drugiej wiadomości. Status płatności widać w panelu na liście wizyt (znaczki „Płatność w toku”, „Opłacona online”, „Do zapłaty na miejscu”).

Pola płatności w `bookings`: patrz [[Schemat-bazy-danych]] (migracja 017). `externalId` płatności w Paymove to `bookings.id`.

## Webhook `POST /webhook/paymove`

`webhook.routes.ts`, rejestrowany jako typ `TRANSACTION` (typ `PAYMENT` jest w dokumentacji Paymove oznaczony jako przestarzały i wysyła tylko `COMPLETED`). Zdarzenia:

- Weryfikacja podpisu: nagłówek `X-Paymove-Signature` w formacie `t=<unix>,v1=<base64>`, HMAC-SHA256 z `"{t}.{surowe body}"` i **całym** sekretem (razem z prefiksem `whsec_`), porównanie `timingSafeEqual`, okno 300 s (`lib/paymove.ts::verifyWebhookSignature`). Surowe body pochodzi z globalnego parsera w `app.ts` (`request.rawBody`).
- `status = COMPLETED` → `handlePaymentCompleted`; `CANCELED` lub `ERROR` → `handlePaymentFailed`; pozostałe statusy i zdarzenia `REFUND` są ignorowane.
- Odpowiedzi: `200` (musi równać się `expectedCode` z rejestracji webhooka; Paymove nie czyta treści), `401` zły podpis, `400` brak konfiguracji, `500` błąd przetwarzania (Paymove ponowi; handlery są idempotentne). `externalId` niebędący UUID jest potwierdzany `200` i pomijany.
- Kolejność zdarzeń nie jest gwarantowana, a to samo zdarzenie może przyjść wielokrotnie.

## Cron: porzucone płatności

Porzucony checkout nie wysyła żadnego zdarzenia, więc `scheduler.service.ts` woła `processPendingPayments()` (wynik w odpowiedzi crona jako `payments: { paid, failed }`). Dla płatności `PENDING` starszych niż `PAYMENT_TIMEOUT_MIN` (15 min; po 50 na przebieg) pyta Paymove o status po `payment_hash`:

- `COMPLETED` → płatność uznana (webhook mógł zginąć),
- `PENDING` / `WAITING_FOR_EXTERNAL_ACTION` → czeka dalej, ale najwyżej 120 min (`PAYMENT_HARD_LIMIT_MIN`),
- brak statusu (404 = klientka nie zaczęła płacić), `CANCELED`, `ERROR` lub przekroczony limit → `FAILED` i wiadomość „zapłacisz na miejscu”.

## Wypłaty: IBAN salonu

Produkt Paymove nie ma konta bankowego. Każda płatność niesie `bankAccountDetails { iban, holderName }` z ustawień salonu (`settings.payments`), więc środki trafiają wprost na konto danego salonu. IBAN jest normalizowany (bez spacji, wielkie litery) i walidowany w API i w formularzu panelu.

## Konfiguracja Paymove (jednorazowo na środowisko)

Sandbox i produkcja są całkowicie oddzielne (klucz, produkt, webhook); `PAYMOVE_ENV` wybiera adres bramki (`https://gateway-api.sandbox.paymove.io` albo `https://api.paymove.io`). Kroki:

1. Produkt: `POST /api/product/pay` z `partnerId` (przydzielany przez Paymove), `productType: CHECKOUT`, nazwą, lokalizacją i strefą `Europe/Warsaw`. Zwrócone `id` to `PAYMOVE_PRODUCT_ID`. Klucz sandbox (`sk_test_…`) pozwala tworzyć produkty przez API, choć panel sandbox tego nie oferuje.
2. Webhook: `POST /api/pay/plugin/webhook` z typem `TRANSACTION`, adresem `…/webhook/paymove`, `expectedCode: 200`, `retries` i `headers` (bez `headers` webhook zapisuje się, ale nigdy nie jest wysyłany), a następnie **przypisanie do produktu** (`POST …/webhook/{id}/products/{productId}`). Odpowiedź zawiera `signingSecret` (`whsec_…`) = `PAYMOVE_WEBHOOK_SECRET`. Webhooka nie da się usunąć przez API, a produkt przyjmuje najwyżej 3 webhooki `TRANSACTION`.
3. Zmienne w Vercel (projekt `slotbot-api`) i redeploy: patrz [[Zmienne-srodowiskowe]].

Testowy BLIK w sandboxie: dowolny kod 6-cyfrowy zaczynający się od `777` (np. `777123`).

## Ograniczenia i niepewności

- **Brak zwrotów:** odwołanie opłaconej wizyty nie zwraca pieniędzy automatycznie; zwroty robi salon ręcznie w panelu Paymove.
- Kwota z webhooka nie jest porównywana z `payment_amount_grosze` (nie ma pewności, czy `amountMinor` to kwota brutto).
- Adres sprawdzania statusu (`getPaymentStatus`) używa hosta bramki (`/api/pay/payment/product/{productId}/subproduct/{hash}/status`, ścieżka z `payment-status.md`). Dokumentacja Paymove podaje też drugi host (`pay-api…/api/payment/product/…`); sprawdzone w sandboxie 2026-12-16: oba zwracają identyczne odpowiedzi (`COMPLETED` dla opłaconej płatności, `404 „Payments for externalId … not found”` dla porzuconej, czyli takiej, której klientka nie zaczęła płacić), więc wybór hosta nie ma znaczenia. Na produkcji adres nie był jeszcze sprawdzany.
- Środowisko produkcyjne Paymove nie jest jeszcze skonfigurowane; działa tylko sandbox.
