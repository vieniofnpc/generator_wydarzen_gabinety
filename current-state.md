# Current state: SlotBot

**Czym to jest:** SaaS dla gabinetów kosmetycznych: klientki rezerwują wizyty przez Messenger, salon zarządza grafikiem w panelu. Monorepo pnpm: apps/api (Fastify), apps/web (Next.js 14), packages/shared. Produkcja na Vercel (slotbot.pl, api.slotbot.pl), baza Supabase `xarqjesjbtyllsjvlvnd`.
**Aktualizacja:** 2026-12-07

## Praca

| Zadanie | Status | Kto | Następny krok |
|---|---|---|---|
| Test na żywo: rezerwacja przez bota | Do zrobienia | Dejw | Odłącz i połącz stronę FB (uprawnienie `page_utility_messaging`), ustaw przerwę 30 min u Doroty, zarezerwuj przez bota. Gotowe, gdy: po 10:00–11:30 pierwszy wolny to 12:00, 10:30–11:30 są „Zasłonięte", a „Moje wizyty" → „Zarezerwuj" → „Nie mam preferencji" daje wybór dnia. |
| Test na żywo: statusy wizyt | Do zrobienia | Dejw | Sprawdź w wyniku `/cron/run` pole `bookingsCompleted`, oznacz odbytą wizytę jako „Nie stawiła się" w panelu i cofnij. |
| Wybór kolejnej funkcji | Czeka | Dejw | Polecana: prośba o opinię po wizycie (po `COMPLETED`, okno 24 h lub Utility). Alternatywa: zadatek, wymaga wyboru dostawcy płatności (Przelewy24, Stripe, BLIK). |
| Powiadomienia Utility (przypomnienia, odwołania) | W toku | Dejw | Odwołaj wizytę z panelu >24 h po ostatniej wiadomości klientki i zobacz, czy dojdzie szablon `slotbot_cancellation_pl`; przy błędzie parametrów zmień `type: 'text'` w `sendUtilityMessage` (`apps/api/src/lib/facebook.ts`) i sprawdź `get_runtime_logs`. |
| Lista oczekujących: test na żywo | Do zrobienia | Dejw | Zapisz się bez wolnych terminów, dodaj termin i sprawdź ostrzeżenie po 23 h i powiadomienie; nie testowano joinów PostgREST w `getWaitlist`. |
| Panel Meta | Na koniec developmentu | Dejw | Zweryfikuj e-mail kontaktowy aplikacji, dodaj App Domains `slotbot.pl`, zrotuj `FB_VERIFY_TOKEN` (był w czacie) i zaktualizuj w Vercel i Meta. |
| Kalendarz WWW do rezerwacji | Czeka | Dejw | Zdecyduj, czy chcesz stronę z kalendarzem otwieraną z przycisku w bocie (bez Messenger Extensions SDK w UE klientka wraca do rozmowy sama). |

## Podjęte decyzje

- Wiadomości proaktywne bez tagów (Meta odrzuca je od 2026-04-27): w oknie 24 h `UPDATE`, poza oknem szablon Utility; lista oczekujących tylko w oknie 24 h z ostrzeżeniem po 23 h.
- One-Time Notification odpada: dokumentacja zwraca 404, brak sprawdzonego formatu.
- Godziny zawsze jawnie w `Europe/Warsaw` (Vercel działa w UTC), przez helpery z `packages/shared/src/utils/dates.ts`.
- Status rezerwacji: `COMPLETED` nadaje cron po `end_time` slotu, `NO_SHOW` oznacza salon ręcznie (z cofnięciem); odbytej wizyty nie można odwołać.
- Nowe wartości enuma Postgresa idą w osobnej migracji, a migracje stosuj na produkcji przed merge'em kodu, który z nich korzysta.
- Cron co 5 min działa z Supabase pg_cron na `slotbot-api.vercel.app/cron/run` (Hobby nie ma częstego crona).

## Gdzie co leży

- Migracje: `supabase/migrations/` (001–014, wszystkie zastosowane na produkcji).
- Przepływ bota: `apps/api/src/services/bot-handler.service.ts`, wiadomości `bot-messenger.service.ts`.
- Statusy rezerwacji i cron: `booking.service.ts`, `scheduler.service.ts`.
- Wysyłka FB i szablony Utility: `apps/api/src/lib/facebook.ts`.
- Dokumentacja: `docs/` (wdrożenie w 07-Srodowisko, TO DO w 08-Roadmap-i-propozycje). Skill `/aktualizuj-dokumentacje` leży lokalnie w `.claude/skills/` (poza gitem, dodanie: `git add -f`).
