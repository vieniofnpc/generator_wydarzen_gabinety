# Current state: SlotBot

**Czym to jest:** SaaS dla gabinetów kosmetycznych: klientki rezerwują wizyty przez Messenger, salon zarządza grafikiem w panelu. Monorepo pnpm: apps/api (Fastify), apps/web (Next.js 14), packages/shared. Produkcja na Vercel (slotbot.pl, api.slotbot.pl), baza Supabase `xarqjesjbtyllsjvlvnd`.
**Aktualizacja:** 2026-12-16

## Praca

| Zadanie | Status | Kto | Następny krok |
|---|---|---|---|
| PR #29: dokumentacja | Czeka | Dejw | Zmerguj PR #29 (płatności, lista oczekujących, poprawki integracji) i dopisz do `apps/api/.env.example` zmienne `PAYMOVE_API_KEY`, `PAYMOVE_PRODUCT_ID`, `PAYMOVE_WEBHOOK_SECRET`, `PAYMOVE_ENV` (Claude nie ma dostępu do tego pliku). Gotowe, gdy: PR zmergowany. |
| Płatności: porzucona płatność | Do zrobienia | Dejw | Rezerwacja z 15.12 (100 zł) ma `FAILED`. Napisz, czy klientka dostała „zapłacisz na miejscu"; potem Claude sprawdza w `get_runtime_logs`, czy cron nie dostaje 404 z adresu statusu płatności (dokumentacja Paymove podaje dwa hosty). |
| Powiadomienia Utility (przypomnienia, odwołania) | Czeka | Dejw | Odłącz i połącz stronę FB, potem odwołaj wizytę >24 h po ostatniej wiadomości klientki. Błąd mówił o `pages_utility_messaging`, kod prosi o `page_utility_messaging` (tak jak dokumentacja Meta): sprawdź w panelu Mety, jakie uprawnienie ma aplikacja. Gotowe, gdy: dojdzie szablon `slotbot_cancellation_pl`. Błąd parametrów: zmień `type: 'text'` w `sendUtilityMessage`, sprawdź `get_runtime_logs`. |
| Wybór kolejnej funkcji | Czeka | Dejw | Wybierz z `docs/08-Roadmap-i-propozycje` (Tier 1: lekki profil klientki, wizard onboardingowy; Tier 2: Instagram DM, statystyki salonu). |

## Podjęte decyzje

- Wiadomości proaktywne bez tagów (Meta odrzuca je od 2026-04-27): w oknie 24 h `UPDATE`, poza oknem szablon Utility; lista oczekujących tylko w oknie 24 h z ostrzeżeniem po 23 h.
- One-Time Notification odpada: dokumentacja zwraca 404, brak sprawdzonego formatu.
- Godziny zawsze jawnie w `Europe/Warsaw` (Vercel działa w UTC), przez helpery z `packages/shared/src/utils/dates.ts`.
- Aftercare po wizycie odpada (okno 24 h zwykle zamknięte, Utility nie niesie długiej notatki).
- Płatność online: opcjonalna, cała cena usługi (nie zadatek), Paymove, IBAN salonu w ustawieniach; rezerwacja powstaje zawsze, zwroty ręcznie w panelu Paymove.
- Paymove działa tylko na sandboxie; produkcja dopiero po decyzji Dejwa (TODO w roadmapie).
- Opinie po wizycie i kalendarz WWW porzucone. Panel Meta (e-mail, App Domains, rotacja `FB_VERIFY_TOKEN`) leży w TODO w docs: nie przypominaj.
- Nowe wartości enuma Postgresa idą w osobnej migracji, a migracje stosuj na produkcji przed merge'em kodu, który z nich korzysta.
- Cron co 5 min działa z Supabase pg_cron na `slotbot-api.vercel.app/cron/run` (Hobby nie ma częstego crona).

## Gdzie co leży

- Migracje: `supabase/migrations/` (001–017, wszystkie zastosowane na produkcji).
- Przepływ bota: `apps/api/src/services/bot-handler.service.ts`, wiadomości `bot-messenger.service.ts`.
- Płatności: `payment.service.ts`, `lib/paymove.ts`, webhook `POST /webhook/paymove` w `webhook.routes.ts`; opis w `docs/03-Backend/Platnosci-online-Paymove.md`.
- Rezerwacje i cron: `booking.service.ts`, `scheduler.service.ts`; lista oczekujących: `waitlist.service.ts`.
- Wysyłka FB i szablony Utility: `apps/api/src/lib/facebook.ts`.
- Zmienne `PAYMOVE_*`: w Vercel w projekcie `slotbot-api`, lokalnie w `.env.local` (poza gitem).
- Dokumentacja: `docs/` (wdrożenie w 07-Srodowisko, TODO w 08-Roadmap-i-propozycje). Skill `/aktualizuj-dokumentacje` leży lokalnie w `.claude/skills/` (poza gitem, dodanie: `git add -f`).
