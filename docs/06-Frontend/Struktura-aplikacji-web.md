---
tags: [frontend, nextjs, mantine]
---

# Struktura aplikacji web (panel administracyjny)

Aplikacja Next.js 14 (App Router) w `apps/web` — panel dla właścicielki salonu. Osobno: publiczny landing page pod `/`.

Zobacz też: [[Stack-technologiczny-i-struktura-repo]], [[API-endpointy]]

## Strony (`src/app/`)

| Ścieżka | Plik | Opis |
|---|---|---|
| `/` | `page.tsx` | Landing page (`components/marketing/LandingPage`); jeśli użytkownik ma aktywną sesję Supabase, przekierowuje do `/dashboard`. |
| `/auth/login` | `auth/login/page.tsx` | Logowanie. |
| `/auth/register` | `auth/register/page.tsx` | Rejestracja (właścicielka + tenant). |
| `/auth/callback` | `auth/callback/page.tsx` | Callback po weryfikacji e-mail / OAuth Supabase. |
| `/dashboard` | `dashboard/page.tsx` | Panel główny — statystyki, dzisiejsze wizyty (od 2026-07-20 z etykietą pracownicy przy każdej wizycie). |
| `/dashboard/calendar` | `dashboard/calendar/page.tsx` | Własny (nie biblioteczny) miesięczny widok kalendarza na CSS grid — sloty jako wydarzenia; od 2026-07-20 chip wizyty i modal szczegółów pokazują imię pracownicy. Płaski widok bez kolumn/swimlane'ów per pracownica (świadomie odłożone na później). |
| `/bookings` | `bookings/page.tsx` | Lista rezerwacji z filtrami (Potwierdzone / Odbyte / Nie stawiła się / Odwołane) i anulowaniem; od 2026-07-20 z kolumną "Pracownica". Przy wizytach, które już się zaczęły, przycisk „Oznacz: klientka się nie stawiła”, a przy nieobecności przycisk cofnięcia; przy imieniu klientki znaczek z liczbą jej nieobecności; przy statusie wizyty znaczek płatności online („Płatność w toku”, „Opłacona online”, „Do zapłaty na miejscu”; brak znaczka = bez płatności online). |
| `/customers` | `customers/page.tsx` | Lista klientek z wyszukiwarką (imię lub telefon, debounce 300 ms): tagi, liczba odbytych wizyt i nieobecności, data ostatniej wizyty. Kliknięcie otwiera profil w panelu bocznym. |
| `/services` | `services/page.tsx` | Katalog zabiegów (CRUD, soft-delete/restore); pole „Przerwa po zabiegu (minuty)” (`buffer_min`) widoczne też na liście jako „+ N min przerwy”; pole „Informacje dla klientki przed zabiegiem” (`prep_notes`, textarea do 1000 znaków), a na karcie zabiegu plakietka „Wskazówki dla klientki”. |
| `/staff` | `staff/page.tsx` | **(2026-07-20)** Zarządzanie pracownicami — CRUD (analogiczny do `/services`) + modal "Zarządzaj zabiegami" do przypisywania usług danej pracownicy (`staff_services`). Zabiegi można przypisać już przy dodawaniu pracownicy (checkboxy, `service_ids`), a kafelek pokazuje listę jej zabiegów. |
| `/slots` | `slots/page.tsx` | Zarządzanie terminami (pojedyncze i masowe tworzenie), od 2026-07-20 z wymaganym wyborem pracownicy (filtrowanym do kwalifikowanych dla wybranej usługi) oraz filtrem/kolumną pracownicy. Wolne terminy kolidujące z rezerwacją pracownicy (lub przerwą po zabiegu) mają etykietę „Zasłonięty” i nie wliczają się do licznika wolnych. |
| `/schedule-templates` | `schedule-templates/page.tsx` | **(2026-08-03)** Cykliczne szablony grafiku — sekcja "Szablony tygodniowe" (CRUD, jeden kafelek na pracownicę ze wszystkimi jej szablonami pogrupowanymi po zabiegu, z tabami aktywne/usunięte jak `/staff`; formularz pozwala wybrać wiele dni naraz („Cały tydzień”), liczbę tygodni generowania i opcjonalną datę końcową) i sekcja "Wyjątki" (tabela urlopów/dni wolnych, per pracownik lub cały salon). Zapis szablonu od razu generuje sloty (odpowiedź API zwraca `generated: N`, pokazywane w powiadomieniu). |
| `/settings` | `settings/page.tsx` | Dane salonu, powiadomienia, integracja z Facebook, **(2026-08-03)** horyzont generowania cyklicznego grafiku (`generationHorizonWeeks`), sekcja „Płatności online” (przełącznik, IBAN i właściciel konta salonu; zapis przez `PATCH /tenant/payments`, walidacja IBAN także w formularzu). |

Profil klientki (`components/customers/CustomerProfile.tsx`, w panelu bocznym `CustomerDrawer.tsx`) pokazuje liczniki, tagi (z podpowiedziami), notatki z datą, historię wizyt z przyciskami „Nie przyszła” / „Cofnij” i usuwanie profilu z potwierdzeniem. Ten sam panel otwiera się z `/customers`, z imienia klientki na liście `/bookings` i z modala wizyty w `/dashboard/calendar`.

Każda sekcja panelu (`bookings`, `services`, `staff`, `slots`, `schedule-templates`, `settings`) ma własny `layout.tsx` osadzający `AppShellLayout`.

## Layout panelu — `components/layout/AppShell.tsx`

- Nagłówek z logo, przełącznikiem motywu (jasny/ciemny, Mantine `useMantineColorScheme`) i menu użytkownika (ustawienia, wylogowanie).
- Boczna nawigacja (`navItems`): Dashboard, Kalendarz, Wizyty, Zabiegi, Pracownicy, Terminy, **Grafik** *(2026-08-03, `/schedule-templates`)*, **Klientki** *(`/customers`)*, Lista oczekujących, Ustawienia — z ikonami `@tabler/icons-react`.
- Responsywność: burger menu na mobile (`useDisclosure`, `useMediaQuery`), automatyczne zamykanie sidebaru po nawigacji.
- Wskaźnik statusu połączenia z Facebookiem w stopce sidebaru (`tenant.fb_connected`).

## Zarządzanie stanem

### Zustand (`lib/store.ts`) — stan klienta

`useAppStore`:
- `colorScheme` — jedyna wartość **trwale zapisywana** (`persist` middleware, klucz `slotbot-app-storage`).
- `sidebarOpen` — stan UI sidebaru.
- `user` / `tenant` — cache sesji (nie persystowany), ustawiany po zalogowaniu/pobraniu danych tenanta, czyszczony przy `clearSession`.

### React Query — stan serwerowy

Każda strona pobiera dane przez `useQuery`/`useMutation` z `@tanstack/react-query`, wołając metody z `apiClient` (`lib/api.ts`). Przykład wzorca (widoczny w `settings/page.tsx`): `useQuery(['tenant'], apiClient.getTenant)`, mutacje z `onSuccess` (invalidacja cache + `notifications.show` z Mantine) i `onError`.

## Klient API — `lib/api.ts`

- Funkcja bazowa `api<T>(endpoint, options)` — dokłada JWT z sesji Supabase (`supabase.auth.getSession()`) jako `Authorization: Bearer`, uderza w `NEXT_PUBLIC_API_URL + /api/v1<endpoint>`.
- `apiClient` — typowany fasadowy obiekt z metodami dla każdego zasobu (auth, tenant, services, staff, slots, schedule-templates, schedule-exceptions, bookings, customers, dashboard, posts) — mapuje 1:1 na endpointy opisane w [[API-endpointy]].
- Błędy: jeśli `response.ok` jest `false`, rzuca `Error` z komunikatem z `error.message` odpowiedzi API.

## Autentykacja po stronie frontendu

- `lib/supabase.ts` — klient przeglądarkowy Supabase (`@supabase/ssr`/`@supabase/supabase-js`).
- Sesja trzymana przez Supabase Auth (JWT w local storage/cookies zależnie od konfiguracji `@supabase/ssr`).
- Strony chronione (dashboard, bookings, services, slots, settings) polegają na tym, że `apiClient` dołączy token — brak dedykowanego middleware Next.js do przekierowań niezalogowanych użytkowników widocznego w przeglądanych plikach (logika przekierowania po sesji jest w `page.tsx` strony głównej).

## Integracja z Facebookiem (frontend)

`hooks/useFacebookSDK.ts` — ładuje Facebook JS SDK, obsługuje `FB.login` (zakres `pages_show_list,pages_manage_metadata,pages_messaging`) i pobranie listy stron użytkownika (`/me/accounts`). Używane w `settings/page.tsx` do przepływu podłączania strony — pełny opis: [[Integracja-Facebook-Messenger]].

## Landing page (`components/marketing/`)

Zestaw sekcji: `Hero`, `Problem`, `Solution`, `Features`, `Demo`, `SocialProof`, `Pricing`, `FAQ`, `FinalCTA`, `Footer`, plus makiety (`mockups/AdminPanelMockup`, `mockups/ChatMockup`) — składane w `LandingPage.tsx`. To publiczna strona marketingowa, oddzielona od logiki panelu.
