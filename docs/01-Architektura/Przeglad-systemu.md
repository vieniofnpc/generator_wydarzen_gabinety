---
tags: [architektura, slotbot]
---

# Przegląd systemu

SlotBot to wielotenantowa aplikacja SaaS dla salonów kosmetycznych/gabinetów ("gabinety"), która automatyzuje rezerwacje zabiegów przez Facebook Messenger. Klientki salonu rezerwują wizyty wyłącznie przez Messenger, bez zakładania konta i bez instalowania aplikacji.

Zobacz też: [[Stack-technologiczny-i-struktura-repo]], [[Schemat-bazy-danych]]

## Główne komponenty

```
Facebook Page (Messenger) ──▶ Webhook (Facebook Graph API)
                                     │
                                     ▼
                        Backend API (Fastify, apps/api)
                                     │
                        ┌────────────┼────────────┐
                        ▼            ▼            ▼
                 Bot Handler   Booking/Slot    Post Generator
                 (state         Service         (FB posts)
                 machine)
                        │            │            │
                        └────────────┼────────────┘
                                     ▼
                        Supabase (PostgreSQL + RLS)
                                     ▲
                                     │
                        Panel administracyjny (Next.js, apps/web)
                                     ▲
                                     │
                        Właścicielka salonu (przeglądarka)
```

Dodatkowo: **Vercel Cron** wywołuje endpoint `/cron/run` co 5 minut — czyści wygasłe blokady terminów, wysyła przypomnienia o wizytach i dogenerowuje sloty z cyklicznych szablonów grafiku.

## Dwaj użytkownicy systemu

1. **Klientka salonu** — komunikuje się wyłącznie przez Messenger, wybiera opcje przez przyciski (quick replies / postbacki). Brak NLP — deterministyczny przepływ sterowany kliknięciami. Zobacz [[Maszyna-stanow-i-przeplyw-rezerwacji]].
2. **Właścicielka salonu** — korzysta z panelu webowego (Next.js) do zarządzania zabiegami, pracownicami, terminami, wizytami i ustawieniami salonu. Zobacz [[Struktura-aplikacji-web]]. Pracownicy (`staff`) nie mają własnego dostępu do panelu ani konta — to wyłącznie zasób planowania zarządzany przez właścicielkę i widoczny dla klientki jako opcja wyboru w Messengerze.

## Kluczowe koncepcje domenowe

- **Tenant** (salon/gabinet) — jednostka izolacji danych. Każda tabela w bazie ma `tenant_id`, a izolacja jest wymuszana przez Row-Level Security w Supabase — patrz [[Bezpieczenstwo-danych-RLS]].
- **Service (zabieg)** — oferowana usługa z czasem trwania (`duration_min`) i opcjonalną ceną.
- **Staff (pracownik)** — *(dodane 2026-07-20)* osoba wykonująca zabiegi w salonie; opcjonalna koncepcja — salon może działać bez skonfigurowanych pracowników (jak w pierwotnym MVP) albo obsługiwać wielu pracowników z przypisaniami do konkretnych usług (`staff_services`).
- **Slot (termin)** — okno czasowe dla konkretnego zabiegu (opcjonalnie też konkretnej pracownicy — `staff_id`), ze statusem `FREE → LOCKED → CONFIRMED`.
- **Booking (rezerwacja)** — potwierdzona rezerwacja slotu przez klientkę, status `CONFIRMED` lub `CANCELLED`.
- **Customer state** — stan maszyny stanów rozmowy Messenger dla danej klientki (per `psid` + `tenant_id`), od 2026-07-20 obejmuje też opcjonalny wybór pracownicy (`SELECT_STAFF`).
- **Schedule template (cykliczny szablon grafiku)** — *(dodane 2026-08-03)* reguła "usługa + pracownik + dzień tygodnia + godziny pracy", z której CRON auto-generuje sloty na rolling horizon; wyjątki (urlopy/dni wolne) wykluczają wybrane daty. Patrz [[Schemat-bazy-danych]].

## Przepływ rezerwacji w skrócie

1. Klientka klika "Get Started" lub przycisk menu w Messengerze.
2. Bot pokazuje listę aktywnych zabiegów (quick replies).
3. Po wyborze zabiegu bot **opcjonalnie** pyta o preferowaną pracownicę (tylko gdy zabieg wykonuje więcej niż jedna osoba — w przeciwnym razie krok jest pomijany), a następnie pokazuje dostępne terminy (max 6 na raz, z paginacją "więcej").
4. Wybór terminu **blokuje** slot (`LOCKED`, blokada wygasa po 10 minutach) i od razu automatycznie potwierdza rezerwację (uproszczony flow — brak osobnego ekranu potwierdzenia w bieżącej implementacji `bot-handler.service.ts`).
5. Slot zmienia status na `CONFIRMED`, tworzony jest rekord `booking`, klientka dostaje potwierdzenie z linkiem do kalendarza Google i przyciskiem odwołania.
6. CRON (co 5 min) wysyła przypomnienia 24h/2h przed wizytą (jeśli włączone w ustawieniach salonu) i zwalnia wygasłe blokady.

Szczegóły: [[Maszyna-stanow-i-przeplyw-rezerwacji]], [[Integracja-Facebook-Messenger]].

## Generator postów na Facebooka

Niezależna funkcja panelu: właścicielka wybiera zabieg i wolne terminy, a system generuje gotową treść posta na Facebooka w jednym z 3 stylów (neutralny, sprzedażowy, krótki) na podstawie szablonów przechowywanych w bazie. Post jest kopiowany ręcznie do schowka i wklejany na Facebooku (brak automatycznej publikacji). Szczegóły: [[Generator-postow-facebook]].
