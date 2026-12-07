# Current state: SlotBot

**Czym to jest:** SaaS dla gabinetów kosmetycznych: klientki rezerwują wizyty przez Messenger, salon zarządza grafikiem w panelu. Monorepo pnpm: apps/api (Fastify), apps/web (Next.js 14), packages/shared. Produkcja na Vercel (slotbot.pl, api.slotbot.pl), baza Supabase `xarqjesjbtyllsjvlvnd`.
**Aktualizacja:** 2026-12-07

## Praca

| Zadanie | Status | Kto | Następny krok |
|---|---|---|---|
| Test na żywo ostatnich zmian | Do zrobienia | Dejw | Po deployu: odłącz i połącz stronę FB w ustawieniach (nowe uprawnienie `page_utility_messaging`), ustaw przerwę 30 min w zabiegach Doroty, zrób rezerwację przez bota (dzień → godzina) i sprawdź, że po 10:00–11:30 pierwszy wolny to 12:00. Gotowe, gdy: rezerwacja przechodzi, a 10:30–11:30 znikają. |
| Powiadomienia Utility (przypomnienia, odwołania) | W toku | Dejw | Odwołaj wizytę z panelu >24 h po ostatniej wiadomości klientki i zobacz, czy dojdzie szablon `slotbot_cancellation_pl`; przy błędzie parametrów zmień `type: 'text'` w `sendUtilityMessage` (`apps/api/src/lib/facebook.ts`) i sprawdź `get_runtime_logs`. |
| Lista oczekujących: test na żywo | Do zrobienia | Dejw | Zapisz się bez wolnych terminów, dodaj termin i sprawdź ostrzeżenie po 23 h i powiadomienie; nie testowano joinów PostgREST w `getWaitlist`. |
| Panel Meta | Czeka | Dejw | Zweryfikuj e-mail kontaktowy aplikacji, dodaj App Domains `slotbot.pl`, zrotuj `FB_VERIFY_TOKEN` (był w czacie) i zaktualizuj w Vercel i Meta. |
| Kalendarz WWW do rezerwacji | Czeka | Dejw | Zdecyduj, czy chcesz stronę z kalendarzem otwieraną z przycisku w bocie (bez Messenger Extensions SDK w UE klientka wraca do rozmowy sama). |
| Ukrywanie zasłoniętych terminów w panelu | Do zrobienia | Claude | Panel pokazuje terminy kolidujące z rezerwacją; ukryj je lub oznacz (logika `overlapsBusy` w `slot.service.ts`). |

## Podjęte decyzje

- Wiadomości proaktywne bez tagów (Meta odrzuca je od 2026-04-27): w oknie 24 h `UPDATE`, poza oknem szablon Utility; lista oczekujących tylko w oknie 24 h z ostrzeżeniem po 23 h.
- One-Time Notification odpada: dokumentacja zwraca 404, brak sprawdzonego formatu.
- Godziny zawsze jawnie w `Europe/Warsaw` (Vercel działa w UTC), przez helpery z `packages/shared/src/utils/dates.ts`.
- `horizon_weeks` szablonu to ruchomy horyzont generowania (puste = ustawienie salonu), osobno `end_date` jako stały koniec.
- Przerwa po zabiegu to `services.buffer_min`; kolizje liczone per pracownica, także między zabiegami.
- Rezerwacja w bocie to dwa kroki: dzień, potem godzina (przyciski, bez nowego stanu w bazie).
- Cron co 5 min działa z Supabase pg_cron na `slotbot-api.vercel.app/cron/run` (Hobby nie ma częstego crona).

## Gdzie co leży

- Migracje: `supabase/migrations/` (001–012, wszystkie zastosowane na produkcji).
- Przepływ bota: `apps/api/src/services/bot-handler.service.ts`, wiadomości `bot-messenger.service.ts`.
- Wysyłka FB i szablony Utility: `apps/api/src/lib/facebook.ts`.
- Dokumentacja: `docs/` (wdrożenie w 07-Srodowisko, TO DO w 08-Roadmap-i-propozycje).
