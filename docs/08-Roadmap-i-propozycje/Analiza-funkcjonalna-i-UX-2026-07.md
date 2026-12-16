# Analiza funkcjonalna i UX/UI — propozycje rozwoju (2026-07-20)

Analiza powstala na bazie przegladu kodu (schemat DB, bot Messenger, generator postow,
dashboard, ustawienia) oraz dokumentu `.claude/Opis_apki_test.md`, a takze wiedzy
o produktach, ktore odnioslo komercyjny sukces w tej branzy (Booksy, Fresha, Vagaro,
Calendly, boty typu ManyChat/Chatfuel).

## Kontekst i zalozenia

- **Etap produktu:** pre-launch / MVP w budowie, brak jeszcze placacych klientow.
- **Filozofia scope:** pierwotny brief (`.claude/Opis_apki_test.md`) swiadomie zawezal
  produkt (brak kont klientek, brak AI-chatu, "nie Booksy/Fresha", jedna wlascicielka
  na salon). **Ustalono, ze jestesmy otwarci na wykroczenie poza te ograniczenia**,
  jesli uzasadnia to wartosc biznesowa.
- **Segment docelowy:** zarowno solo-gabinety, jak i male salony z kilkoma pracownicami
  (oba segmenty naraz).

Jesli w przyszlosci scope zostanie ponownie zawezony albo produkt trafi do realnych
klientow, czesc priorytetow ponizej moze wymagac przegladu.

---

## Tier 0 — decyzja architektoniczna do podjecia teraz

### Multi-pracownik / multi-zasob — ✅ ZREALIZOWANE (2026-07-20)

Wdrozone w pelnym zakresie ustalonym z uzytkownikiem: schemat DB (migracje
`005_add_staff.sql`, `006_add_select_staff_state.sql`), krok `SELECT_STAFF` w bocie
Messenger (pomijany automatycznie gdy zabieg ma <=1 kwalifikowana pracownice),
przypisania usluga-pracownica (`staff_services`), panel CRUD (`/staff`) oraz
widocznosc pracownicy na Terminach/Wizytach/Dashboardzie/Kalendarzu. Poza zakresem
tego przebiegu (swiadomie): przebudowa kalendarza na kolumny/swimlane per pracownica.
Szczegoly techniczne: [[Schemat-bazy-danych]], [[Maszyna-stanow-i-przeplyw-rezerwacji]],
[[API-endpointy]], [[Warstwa-serwisow-i-middleware]], [[Struktura-aplikacji-web]].

Ponizszy opis (pierwotna propozycja) zostawiony jako zapis kontekstu decyzji:

Dzis schemat (`supabase/migrations/001_initial_schema.sql`) zaklada jedna osobe na
salon — `slots` laczy sie tylko z `service_id`, nie ma pojecia pracownicy. To
fundamentalna luka, jesli celujemy tez w male zespoly — kazdy powazny gracz (Booksy,
Fresha, Vagaro) ma "wybierz pracownice" jako osobny krok rezerwacji.

**Propozycja:** dodac tabele `staff` + `slots.staff_id` (nullable, zeby solo-gabinety
mogly to po prostu ignorowac). Bot dostaje opcjonalny krok `SELECT_STAFF` w maszynie
stanow, uruchamiany tylko gdy salon ma >1 aktywna pracownice.

To jest tanie do zrobienia teraz (przed rozrostem kodu), a bardzo drogie do
retrofitowania pozniej.

---

## Tier 1 — najwyzszy zwrot, realne do zrobienia przed/tuz po starcie

1. **Zadatek / przedplata przy rezerwacji (redukcja no-show).** — ✅ ZREALIZOWANE (2026-12-16), w zmienionej formie

   Wdrozone jako **opcjonalna platnosc calej ceny uslugi przed wizyta** przez Paymove
   (nie zadatek): salon wlacza ja w ustawieniach z wlasnym IBAN-em, klientka wybiera
   „Zapłać teraz” lub „Na miejscu”, rezerwacja powstaje zawsze. Migracja 017,
   `payment.service.ts`, `lib/paymove.ts`, `POST /webhook/paymove`. Dziala na sandboxie;
   produkcja Paymove i zwroty nie sa jeszcze zrobione. Opis: [[Platnosci-online-Paymove]].
   Ponizej pierwotna propozycja (zapis kontekstu decyzji):

   To *the* killer feature w tej branzy — Fresha zbudowalo caly model biznesowy
   wokol tego. Nawet prosta integracja Przelewy24/BLIK z malym zadatkiem na etapie
   `CONFIRMATION` rozwiazuje glowny bol wlascicielek: klientki, ktore nie przychodza
   i nie odwoluja wizyty.

2. **Waitlista + auto-fill zwolnionych terminow.** — 🚧 W TOKU (2026-12-05, branch `feat/waitlist-notifications`)

   Zakres wdrozenia: przycisk „Powiadom mnie” gdy brak zabiegow/terminow, powiadomienie
   przez bota tylko w oknie 24h Messengera (ostrzezenie po 23h i prosba o ponowny zapis),
   lista oczekujacych w panelu salonu (`/waitlist`), telefon salonu w Ustawieniach.
   Uwaga: zgoda jednorazowa (OTN) i Recurring Notifications nie sa dostepne dla nowych
   integracji, a platne Marketing Messages nie dzialaja w PL/UE (dokumentacja Meta).
   Pierwotny opis:

   Gdy ktos anuluje wizyte, bot automatycznie pyta kolejna osobe z listy chetnych
   "czy chcesz zajac ten termin?". Wykorzystuje istniejacy mechanizm lockow
   (`slot.service.ts`), niski koszt budowy, bezposredni wplyw na przychod salonu
   (puste sloty = stracone pieniadze).

3. **Cykliczne szablony grafiku.** — ✅ ZREALIZOWANE (2026-08-03)

   Wdrozone: tabele `schedule_templates` (godziny pracy tygodniowo per
   usluga+pracownik) i `schedule_exceptions` (urlopy/dni wolne — per pracownik
   lub caly salon), panel `/schedule-templates` (CRUD szablonow i wyjatkow),
   generowanie natychmiastowe przy zapisie szablonu oraz rolling-horizon w tle
   przez CRON (`generateSlotsFromTemplates`), horyzont generowania
   konfigurowalny per salon w Ustawieniach (domyslnie 8 tygodni). Dodanie
   wyjatku na okres z juz wygenerowanymi wolnymi terminami kasuje je od razu;
   blokowane, jesli w okresie sa juz potwierdzone wizyty. Szczegoly:
   [[Schemat-bazy-danych]], [[API-endpointy]], [[Warstwa-serwisow-i-middleware]],
   [[Struktura-aplikacji-web]].

   Ponizszy opis (pierwotna propozycja) zostawiony jako zapis kontekstu decyzji:

   Obecnie sloty tworzy sie recznie/blokowo (`apps/web/src/app/slots/page.tsx`).
   Warto dodac "godziny pracy tygodniowo + wyjatki (urlop, dzien wolny)" i
   auto-generowac sloty na kolejne N tygodni. Realizuje wprost obietnice z briefu
   ("usprawnia zapisy") i oszczedza wlascicielce najwiecej czasu.

4. **Prosba o opinie po wizycie.**
   W ustawieniach jest juz toggle `postVisit` (`apps/web/src/app/settings/page.tsx`),
   ale trzeba upewnic sie, ze wysylana wiadomosc faktycznie zawiera link do
   wystawienia opinii na Google/FB — jeden z najtanszych kanalow pozyskiwania nowych
   klientek dla lokalnego biznesu.

5. **Lekki profil klientki (notatki, tagi, licznik wizyt/no-show).** — ✅ ZREALIZOWANE (2026-12-16)
   Nie lamie zasady "brak kont klientek" — to dane widoczne tylko dla salonu
   (np. "alergia na...", "VIP", "3. wizyta"). Maly koszt, duza wartosc percepcyjna.

   Wdrozone: migracja 018 (`customer_notes`, `customer_tags`), trasy `/api/v1/customers`,
   rozbudowany `customer.service.ts`, strona `/customers` oraz panel boczny profilu
   (`components/customers/`) otwierany takze z listy wizyt i kalendarza. Liczniki
   (odbyte, nieobecnosci, odwolane, nadchodzace) wynikaja z `bookings.status`,
   bez nowych kolumn. Notatki to lista wpisow z data, tagi sa wlasne salonu
   (bez wzgledu na wielkosc liter). Poza zakresem: laczenie profili tej samej osoby
   z roznymi PSID, role pracownikow (panel ma jedno konto salonu).

6. **Wizard onboardingowy.**
   Skoro produkt jest pre-launch, czas aktywacji (signup → pierwszy zywy post z
   terminami) decyduje o wszystkim. Gotowe szablony uslug, przykladowe godziny
   pracy, prowadzenie za reke przez polaczenie FB i wygenerowanie pierwszego posta
   jednym klikneciem.

---

## Tier 2 — dzwignia wzrostu po starcie

- **Instagram DM jako drugi kanal.** Meta obsluguje wiadomosci Instagram Business
  przez ten sam Graph API co Messenger — maszyna stanow bota jest w duzej mierze
  kanalo-agnostyczna, wiec koszt kranowy jest nizszy niz budowa od zera. W polskich
  salonach beauty Instagram czesto wygrywa z FB jako glowny kanal.
- **Statystyki dla wlascicielki**: najpopularniejsze zabiegi, godziny szczytu,
  % no-show, powracajace klientki. Pomaga tez zoptymalizowac *kiedy* generowac posty.
- **Inteligentne sugestie do generatora postow** — "te godziny historycznie slabo
  sie zapelniaja, wrzuc je do posta" / "najlepsza pora na publikacje to X". To realna
  przewaga nad Booksy (brak automatyzacji postow FB) — unikalny wyroznik produktu,
  wart poglebiania zamiast tylko dorownywania konkurencji gdzie indziej.
- **Kampanie "win-back"** do listy klientek (np. "jutro mamy wolne terminy") —
  dziala, ale wymaga uwagi na polityke Messengera (24h window + message tags), zeby
  nie zbanowac strony.

---

## Tier 3 — wieksze zaklady, nie teraz

- WhatsApp Business API (inny provider, wiekszy koszt integracji).
- Pelna dwukierunkowa synchronizacja z Google Calendar.
- Publiczny widget rezerwacyjny (landing/QR do m.me) jako alternatywa dla
  Messengera.

---

## UX/UI — konkretne usprawnienia

- **Dashboard** pokazuje dzis tylko liste wizyt + statystyki. Warto dodac sekcje
  **"wymaga dzialania"** (wygasajace locki, zmiany terminu czekajace na
  potwierdzenie klientki — brief sam to sugerowal: *"Czekamy na potwierdzenie
  klientki"*). Realizuje wprost zasade z briefu: "w 5 sekund odpowiedz, co mam
  teraz zrobic".
- **Puste stany / checklisty onboardingowe** zamiast suchego "brak wizyt" (np.
  "dodaj pierwsza usluge → wygeneruj terminy → polacz Facebook").
- Sprawdzic, czy mobilny **dolny pasek nawigacji** (opisany w brifie:
  Dzis/Kalendarz/Wizyty/Klientki/Wiecej) faktycznie jest zaimplementowany — nie
  bylo go widac w przegladnietych plikach layoutow.
- **Akcje masowe** na liscie terminow (np. odwolaj caly dzien z powodu choroby)
  zamiast pojedynczych klikniec.

---

## Otwarte pytania / kolejne kroki

Do rozstrzygniecia przy planowaniu wdrozenia:

- Ktory punkt z Tier 0/1 wdrazamy najpierw?
- Model danych dla multi-pracownik — pelny projekt schematu (tabele, RLS, wplyw na
  bota) przed implementacja.
- ~~Wybor dostawcy platnosci~~ — rozstrzygniete 2026-12-16: Paymove, platnosc przed wizyta
  opcjonalna (patrz pozycja 1 w Tier 1).

---

## TODO (odlozone, bez przypominania)

- **Prosba o opinie po wizycie** — porzucona na teraz (2026-12-16); po `COMPLETED`, okno 24 h
  lub Utility.
- **Platnosci Paymove na produkcji** — dzis dziala tylko sandbox. Przejscie wymaga nowego
  klucza `sk_live_`, produktu i webhooka w srodowisku produkcyjnym (osobny sekret), potem
  `PAYMOVE_ENV=production` w Vercel (projekt `slotbot-api`). Opis: [[Platnosci-online-Paymove]].
- **Panel Meta (na koniec developmentu):** zweryfikowac e-mail kontaktowy aplikacji, dodac
  App Domains `slotbot.pl`, zrotowac `FB_VERIFY_TOKEN` (byl w czacie) i zaktualizowac w
  Vercel i Meta.
