---
tags: [facebook, messenger, integracja, webhook]
---

# Integracja z Facebook Messenger

Zobacz też: [[Maszyna-stanow-i-przeplyw-rezerwacji]], [[Bezpieczenstwo-danych-RLS]], [[API-endpointy]]

## Podłączenie strony Facebook (panel administracyjny)

Flow inicjowany na stronie ustawień (`apps/web/src/app/settings/page.tsx`) przez hook `useFacebookSDK` (`apps/web/src/hooks/useFacebookSDK.ts`):

1. Frontend ładuje Facebook JS SDK (`connect.facebook.net/pl_PL/sdk.js`), inicjalizuje `FB.init` z `NEXT_PUBLIC_FB_APP_ID`, wersja API `v18.0`.
2. Właścicielka klika "Połącz z Facebook" → `FB.login` z zakresem uprawnień: `pages_show_list`, `pages_manage_metadata`, `pages_messaging`, `page_utility_messaging` (to ostatnie potrzebne do szablonów Utility, patrz „Wysyłka wiadomości”).
3. Po zalogowaniu frontend pobiera listę stron (`FB.api('/me/accounts', ...)`) — jeśli jedna strona, łączy automatycznie; jeśli więcej, pokazuje modal wyboru.
4. Frontend wywołuje `POST /api/v1/tenant/facebook/connect` z `access_token` i `page_id`.
5. Backend (`tenant.routes.ts`):
   - `exchangeToken` — zamienia krótkożyjący token użytkownika na długożyjący (`lib/facebook.ts`).
   - `getPageAccessToken` — pobiera token strony (page access token) na bazie długożyjącego tokenu użytkownika.
   - `connectFacebookPage` — zapisuje `fb_page_id` i **zaszyfrowany** token strony (patrz [[Bezpieczenstwo-danych-RLS]]).
   - `setupMessengerProfile` — konfiguruje przycisk "Get Started" (payload `GET_STARTED`) i persistent menu (📅 Zarezerwuj wizytę / 📋 Moje wizyty).
   - `subscribePageToWebhook` — subskrybuje stronę na pola `messages`, `messaging_postbacks` w aplikacji FB.

Odłączenie (`POST /tenant/facebook/disconnect`) czyści `fb_page_id` i token — bot przestaje odpowiadać na wiadomości tej strony.

## Webhook — odbiór zdarzeń

Trasa: `apps/api/src/routes/webhook.routes.ts`, prefiks `/webhook`. Ten sam plik tras obsługuje też webhook płatności Paymove (`POST /webhook/paymove`); nie dotyczy on Messengera, opis w [[Platnosci-online-Paymove]].

### Weryfikacja (`GET /webhook/messenger`)

Standardowy handshake Facebooka: porównanie `hub.verify_token` z `FB_VERIFY_TOKEN`, zwrot `hub.challenge` jeśli zgodny.

### Odbiór zdarzeń (`POST /webhook/messenger`)

1. **Walidacja podpisu** (`middleware/webhook.ts::validateFacebookSignature`) — HMAC SHA-256 na surowym body z `FB_APP_SECRET`, nagłówek `x-hub-signature-256`.
2. Zdarzenia są przetwarzane **przed** odpowiedzią `EVENT_RECEIVED`: na Vercelu (serverless) funkcja może zostać zamrożona zaraz po wysłaniu odpowiedzi, a Facebook czeka na nią do ok. 20 s. Wyjątek: ładunek z `object` innym niż `page` jest ignorowany i potwierdzany od razu.
3. Iteracja po `entry[]` → `messaging[]` (kolejno, błąd jednego zdarzenia jest logowany i nie przerywa pozostałych):
   - **Idempotencja** — `claimWebhookEvent` (`middleware/webhook.ts`) atomowo wstawia klucz `<pageId>:<psid>:<message.mid | postback.mid | timestamp>` do tabeli `processed_webhook_events` (unikalny `event_id`); naruszenie unikalności (`23505`) oznacza duplikat z retry Facebooka i zdarzenie jest pomijane. Mechanizm działa między instancjami serverless, wpisy starsze niż 2 dni czyści cron, a przy nieoczekiwanym błędzie bazy zdarzenie jest przetwarzane (duplikat jest mniejszym złem niż utrata wiadomości).
   - Rozpoznanie typu zdarzenia: `postback`, `message.quick_reply`, `message.text`, `optin` → wywołanie `handleMessengerEvent` z odpowiednim typem. Każde takie zdarzenie od klientki odnawia jej okno 24 h (`touchCustomerWindow`, `customers.last_message_at`).
4. Obsługa `entry.changes` (komentarze pod postem) — obecnie tylko logowanie, przygotowane pod funkcję automatycznej prywatnej odpowiedzi na komentarz (`lib/facebook.ts::replyToComment` istnieje, ale nie jest jeszcze podpięte do handlera).

## Wysyłka wiadomości (Send API)

`lib/facebook.ts::sendMessage(pageAccessToken, psid, message, messagingType = 'RESPONSE')`:

- Odpowiedzi na działanie klientki: `messaging_type: 'RESPONSE'`.
- Wiadomości proaktywne (przypomnienia, odwołania, lista oczekujących) **w oknie 24 h** od ostatniej wiadomości klientki: `messaging_type: 'UPDATE'`. Okno liczone z `customers.last_message_at` (odnawianego przy każdym zdarzeniu od klientki), z 30 min zapasem (`isInsideStandardWindow`).
- Wiadomości proaktywne **poza oknem**: szablon Utility (`sendUtilityMessage`, `messaging_type: 'UTILITY'`). Szablony `slotbot_reminder_pl` i `slotbot_cancellation_pl` są tworzone automatycznie przy pierwszej wysyłce (`ensureUtilityTemplate`), co wymaga uprawnienia `page_utility_messaging` — po jego dodaniu stronę FB trzeba odłączyć i połączyć ponownie w ustawieniach.
- Notatka `services.prep_notes` („Przed wizytą”) trafia do przypomnienia 24 h tylko wtedy, gdy idzie ono zwykłą wiadomością w oknie 24 h. Szablon Utility (`slotbot_reminder_pl`) ma stały tekst z 4 parametrami i notatki nie zawiera; ta zawsze jest w potwierdzeniu rezerwacji.
- Tagi wiadomości (np. `CONFIRMED_EVENT_UPDATE`) nie są używane: Meta odrzuca je od 2026-04-27. Lista oczekujących działa tylko w oknie 24 h (ostrzeżenie po 23 h).

Typy wiadomości obsługiwane przez `MessageContent` (`packages/shared/src/types/messenger.ts`): zwykły tekst, tekst z quick repliami (max 13, tytuł max 20 znaków — `MAX_QUICK_REPLIES`, `MAX_QUICK_REPLY_TITLE_LENGTH`), generic template (karty z przyciskami `web_url` / `postback`) oraz szablon przycisków (`ButtonTemplateContent`: tekst do 640 znaków i do 3 przycisków w jednej wiadomości, używany w potwierdzeniu wizyty).

## Payloady bota

Format payloadów postbacków/quick reply (`BotPayload`, `parsePayload` w `packages/shared/src/types/messenger.ts`):

| Payload | Znaczenie |
|---|---|
| `GET_STARTED` | Pierwszy kontakt / kliknięcie przycisku startowego |
| `BOOK_START` | Rozpoczęcie rezerwacji |
| `SERVICE_<id>` | Wybór zabiegu |
| `STAFF_<id>` / `STAFF_ANY` | Wybór pracownicy / „Nie mam preferencji” |
| `DAYS_<n>` | Wybór dnia, strona od pozycji `n` (`DAYS_0` = pierwsza) |
| `DATE_<YYYY-MM-DD>` / `DATE_<YYYY-MM-DD>_<n>` | Wybór godziny w danym dniu, opcjonalnie strona od pozycji `n` |
| `SLOT_<id>` | Wybór terminu (godziny) |
| `BOOK_DONE` | „To wszystko” (przycisk ze starszych potwierdzeń; obecne potwierdzenie już go nie wysyła) |
| `PAY_NOW_<slotId>` / `PAY_ONSITE_<slotId>` | Wybór „Zapłać teraz” / „Na miejscu” przy włączonych płatnościach online; rezerwacja powstaje w obu przypadkach, [[Platnosci-online-Paymove]] |
| `WAITLIST_JOIN_<id>` | Zapis na listę oczekujących (`id` zabiegu lub `ANY`) |
| `CONFIRM_BOOKING` | Potwierdzenie rezerwacji (ścieżka zapasowa) |
| `BOOK_MANAGE` | Przejście do "moje wizyty" |
| `MANAGE_BOOKING_<id>` | Wybrana wizyta z listy „Moje wizyty”: menu zmiany terminu / odwołania |
| `RESCHEDULE_<id>` | Zmiana terminu konkretnej rezerwacji (bez anulowania) |
| `CANCEL_BOOKING_<id>` | Anulowanie konkretnej rezerwacji |
| `MORE_SLOTS` | Przestarzały przycisk starej listy terminów; obsługiwany jak `DAYS_0` |
| `BACK_TO_MENU` | Powrót do menu głównego |

## Profil Messengera dla strony

`setupMessengerProfile` ustawia dwie rzeczy przez Graph API (`/me/messenger_profile`):
- **Get Started button** — `{ get_started: { payload: 'GET_STARTED' } }`.
- **Persistent menu** — stały widoczny w Messengerze skrót do "📅 Zarezerwuj wizytę" i "📋 Moje wizyty".

## Wersja API i konfiguracja

- Wersja Graph API: `v18.0` (`FB_GRAPH_API_VERSION`, `packages/shared/src/utils/constants.ts`).
- Zmienne środowiskowe: patrz [[Zmienne-srodowiskowe]] (`FB_APP_ID`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN`, `NEXT_PUBLIC_FB_APP_ID`).
