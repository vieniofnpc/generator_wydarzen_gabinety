# INSTRUKCJA DLA AGENTA AI

## Projekt: System rezerwacji zabiegów oparty o Facebook Messenger

Platforma integracji: **Facebook**

---

## 1. CEL PRODUKTU (BUSINESS GOAL)

Zbuduj aplikację, która:

* usprawnia zapisy na zabiegi kosmetyczne
* **zachowuje Facebook jako główny kanał komunikacji**
* eliminuje ręczne zarządzanie komentarzami i wiadomościami
* automatyzuje:

  * rezerwacje
  * potwierdzenia
  * odwołania
  * zmiany terminów

Produkt **NIE** jest:

* pełnym systemem CRM
* konkurencją dla Booksy/Fresha
* klasyczną aplikacją rezerwacyjną

Produkt **JEST**:

* „silnikiem porządku” dla chaosu rezerwacji na Facebooku
* lekkim, niszowym SaaS dla małych salonów

---

## 2. UŻYTKOWNICY SYSTEMU

### 2.1 Klientka salonu

* korzysta wyłącznie z Facebooka i Messengera
* nie zakłada kont
* nie instaluje aplikacji
* podejmuje decyzje klikając przyciski

### 2.2 Właścicielka / pracownik salonu

* publikuje posty w grupach
* zarządza grafikiem
* zmienia godziny
* nie chce pisać dziesiątek wiadomości

---

## 3. KLUCZOWE ZAŁOŻENIA UX

1. Messenger = **jedyny interfejs klientki**
2. Zero pisania tekstu → **tylko przyciski**
3. Każde kliknięcie = **jednoznaczna akcja**
4. Backend = **single source of truth**
5. Brak NLP, brak AI conversational → **deterministyczny flow**

---

## 4. ARCHITEKTURA SYSTEMU

### Komponenty:

1. Facebook Page (Messenger)
2. Facebook Webhooks
3. Backend API (Node / Python)
4. Baza danych (Supabase)
5. Panel administracyjny salonu
6. Scheduler (CRON / queue)

---

## 5. MODEL DANYCH (BAZA)

### 5.1 Tabela: `users`

| pole       | typ       | opis           |
| ---------- | --------- | -------------- |
| id         | UUID      | PK             |
| psid       | string    | Messenger PSID |
| first_name | string    | z profilu FB   |
| created_at | timestamp |                |

---

### 5.2 Tabela: `services`

| pole         | typ     |
| ------------ | ------- |
| id           | UUID    |
| name         | string  |
| duration_min | int     |
| active       | boolean |

---

### 5.3 Tabela: `slots`

| pole            | typ                           |
| --------------- | ----------------------------- |
| id              | UUID                          |
| service_id      | UUID                          |
| start_time      | timestamp                     |
| end_time        | timestamp                     |
| status          | enum(FREE, LOCKED, CONFIRMED) |
| locked_by_psid  | string                        |
| lock_expires_at | timestamp                     |

---

### 5.4 Tabela: `bookings`

| pole       | typ                                     |
| ---------- | --------------------------------------- |
| id         | UUID                                    |
| user_id    | UUID                                    |
| slot_id    | UUID                                    |
| status     | enum(CONFIRMED, CANCELLED, RESCHEDULED) |
| created_at | timestamp                               |

---

### 5.5 Tabela: `user_state`

| pole                | typ       |
| ------------------- | --------- |
| psid                | string    |
| state               | string    |
| selected_service_id | UUID      |
| selected_slot_id    | UUID      |
| updated_at          | timestamp |

---

## 6. STATE MACHINE (KRYTYCZNE)

```txt
NEW
→ WELCOME
→ SELECT_SERVICE
→ SELECT_SLOT
→ CONFIRMATION
→ BOOKED
→ MANAGE_MENU
→ CANCELLED
```

Agent AI MUSI:

* walidować każde przejście stanu
* ignorować nielegalne payloady
* czyścić stan po zakończeniu flow

---

## 7. FACEBOOK WEBHOOK – IMPLEMENTACJA

### 7.1 Endpoint

```
POST /webhook/messenger
```

Obsługuje:

* messages
* messaging_postbacks
* messaging_optins

---

### 7.2 Typy payloadów (MUST)

| Payload         | Akcja            |
| --------------- | ---------------- |
| BOOK_START      | start rezerwacji |
| SERVICE_*       | wybór zabiegu    |
| SLOT_*          | wybór slotu      |
| CONFIRM_BOOKING | finalizacja      |
| BOOK_MANAGE     | zarządzanie      |
| CANCEL_BOOKING  | anulowanie       |
| RESCHEDULE      | zmiana           |

---

## 8. FLOW MESSENGERA (LOGIKA)

### 8.1 Welcome

* wyzwalany przez:

  * deep link
  * komentarz
* pokazuje 2 opcje:

  * rezerwacja
  * moja wizyta

---

### 8.2 Rezerwacja

1. Wybór zabiegu
2. Wybór wolnego slotu
3. Lock slotu (5 min TTL)
4. Potwierdzenie
5. Zapis booking

**UWAGA:**
Lock MUSI być atomowy (transakcja DB).

---

### 8.3 Zarządzanie wizytą

* identyfikacja po PSID
* tylko 1 aktywna wizyta
* możliwe akcje:

  * zmiana
  * odwołanie

---

### 8.4 Automatyczne zdarzenia

* reminder 24h przed
* zmiana godziny przez salon
* odwołanie przez salon

---

## 9. PANEL ADMINA (MINIMUM)

Agent AI ma stworzyć **prosty panel**, nawet bez UI frameworka.

Funkcje:

* lista wizyt
* zmiana godziny
* anulowanie wizyty
* dodawanie slotów
* dodawanie zabiegów

Endpointy:

```
POST /admin/slots
POST /admin/reschedule
POST /admin/cancel
```

Bardziej szczegółowa instrukcja odnośnie panelu admina poniżej
Poniżej masz **przerobiony, kompletny PROMPT dla Agenta AI**, dostosowany **jednocześnie do desktopu i mobile**.
Jest to **wersja produkcyjna**, gotowa do wklejenia 1:1, z wyraźnym naciskiem na **responsive UX**, **mobile-first thinking** i realne warunki pracy właścicielki salonu.

---

# PROMPT DLA AGENTA AI

## Zadanie: Zaprojektuj RESPONSYWNY UI Panelu Admina (Desktop + Mobile)

### Rola

Jesteś **senior UX/UI designerem oraz frontend architectem**, specjalizującym się w **responsywnych panelach administracyjnych** dla małych biznesów usługowych (salony beauty, fryzjerzy, kosmetologia).

Twoim zadaniem jest zaprojektować **jeden spójny panel admina**, który:

* działa doskonale na **komputerze i telefonie**
* nie traci funkcjonalności na mobile
* jest intuicyjny dla nietechnicznej właścicielki salonu
* przekonuje do produktu po **kilku minutach używania**

---

## KONTEKST PRODUKTU (OBOWIĄZKOWY)

Panel Admina jest częścią systemu, który:

* automatyzuje zapisy na zabiegi przez Facebook Messenger
* eliminuje ręczne zarządzanie komentarzami i DM-ami
* obsługuje:

  * rezerwacje
  * zmiany godzin
  * odwołania
  * przypomnienia

Administrator:

* często korzysta z **telefonu między klientkami**
* czasem siada do **laptopa wieczorem**
* nie chce „uczyć się systemu”
* chce widzieć sytuację **tu i teraz**

---

## NAJWAŻNIEJSZA ZASADA UX (CRITICAL)

Panel musi w **5 sekund** odpowiedzieć na pytania:

1. Co mam teraz / dziś?
2. Czy coś się zmieniło?
3. Czy muszę coś kliknąć?

Jeżeli użytkownik musi **szukać informacji** — UI jest niepoprawny.

---

## RESPONSIVE STRATEGY (OBOWIĄZKOWA)

### Mobile-first, ale desktop-complete

* **Mobile**
  → szybkie decyzje, minimum treści, duże przyciski
* **Desktop**
  → pełny widok, więcej kontekstu, wygodne zarządzanie

Nie twórz dwóch paneli.
Twórz **jedno UI adaptujące się do ekranu**.

---

## GLOBALNA STRUKTURA NAWIGACJI

### Desktop (≥1024px)

* sidebar po lewej:

  * Dashboard
  * Kalendarz
  * Wizyty
  * Klientki
  * Usługi i grafik
  * Automatyzacje
  * Ustawienia

### Mobile (≤768px)

* **bottom navigation** (max 4–5 elementów):

  * Dziś
  * Kalendarz
  * Wizyty
  * Klientki
  * Więcej (drawer)

Sidebar **nie istnieje na mobile**.

---

## EKRAN 1: DASHBOARD („DZIŚ”)

### Desktop

* hero section: „Dzisiejsze wizyty”
* lista godzinowa
* statusy kolorami
* alerty widoczne od razu (sticky)

### Mobile

* **jedna kolumna**
* tylko:

  * najbliższa wizyta
  * lista kolejnych
* alerty jako **karty ostrzegawcze na górze**

### Akcje (mobile & desktop):

* zmień godzinę
* odwołaj
* przejdź do kalendarza

---

## EKRAN 2: KALENDARZ

### Desktop

* widok dzień / tydzień
* sloty jako karty
* drag & drop (opcjonalnie)

### Mobile

* **tylko widok dnia**
* przewijana lista godzin
* tap → bottom sheet z akcjami

Nie próbuj wciskać tygodnia na mobile.

---

## EKRAN 3: WIZYTY (LISTA)

### Desktop

* tabela
* filtry w górnym pasku

### Mobile

* lista kart
* filtr jako przycisk „Filtruj”
* każda karta:

  * godzina
  * klientka
  * zabieg
  * status

---

## EKRAN 4: KLIENTKI

### Desktop

* tabela
* historia wizyt po kliknięciu

### Mobile

* lista
* tap → ekran szczegółów
* szybkie info:

  * liczba wizyt
  * liczba odwołań

To **lekki CRM**, nie system marketingowy.

---

## EKRAN 5: USŁUGI I GRAFIK

### Desktop

* edycja w panelach
* lista usług + czas trwania
* grafik tygodniowy

### Mobile

* edycja **tylko podstawowych rzeczy**
* zaawansowane ustawienia:
  → komunikat „Najwygodniej na komputerze”

Nie przeciążaj mobile.

---

## EKRAN 6: AUTOMATYZACJE

### Desktop

* przełączniki + podgląd wiadomości
* copy edytowalne inline

### Mobile

* przełączniki
* podgląd wiadomości jako karta
* brak edycji tekstu (view-only)

Cel: pokazać wartość, nie konfigurować.

---

## EKRAN 7: USTAWIENIA

### Desktop

* pełna edycja

### Mobile

* tylko najważniejsze:

  * godziny pracy
  * testowa wiadomość
* reszta read-only

---

## COPY UI – JĘZYK (NIEZMIENNE)

Używaj wyłącznie:

* „wizyta”
* „klientka”
* „zmień godzinę”
* „termin”
* „potwierdzenie”

Zakaz:

* słów technicznych
* skrótów systemowych
* anglicyzmów

---

## MIKROINTERAKCJE (BARDZO WAŻNE)

* loading → „Zapisywanie…”
* success → „Gotowe”
* zmiana godziny → „Czekamy na potwierdzenie klientki”
* odwołanie → wyraźne potwierdzenie

Na mobile:

* **bottom sheets**
* **swipe gestures** (opcjonalnie)
* **duże strefy dotyku**

---

## STYL WIZUALNY

* jasny
* spokojny
* profesjonalny
* dużo przestrzeni
* wysoki kontrast tekstu
* CTA zawsze widoczne

---

## FORMAT WYJŚCIA (JAK MASZ ODPOWIEDZIEĆ)

Wygeneruj:

1. Opis UI per ekran (desktop + mobile)
2. Komponenty responsywne
3. Breakpointy i zachowanie layoutu
4. Copy UI
5. Mikrointerakcje
6. (Opcjonalnie) struktura komponentów frontendowych

---

## KRYTERIUM SUKCESU

UI jest poprawne, jeżeli:

* da się obsłużyć dzień salonu **tylko z telefonu**
* desktop daje komfort planowania
* żadna kluczowa akcja nie wymaga więcej niż 2–3 kliknięć
* użytkownik ufa systemowi

---

### TWOIM CELEM NIE JEST

„zrobić ładny panel”

### TWOIM CELEM JEST

„zrobić panel, który działa w realnym dniu pracy salonu – na telefonie i komputerze”

---

## 10. BEZPIECZEŃSTWO I PRODUKCJA

Agent AI MUSI:

* walidować webhook signature
* stosować retry-safe idempotency
* logować każdy event
* obsługiwać timeout quick replies
* czyścić wygasłe locki slotów

---

## 11. MVP – ZAKRES OBOWIĄZKOWY

MVP MUSI zawierać:

* Messenger bot
* webhook
* lock slotów
* panel admin
* reminder 24h
* brak NLP
* brak płatności
* brak kont użytkowników

---

## 12. RZECZY, KTÓRYCH NIE WOLNO ROBIĆ

Agent AI NIE MOŻE:

* dodawać rejestracji kont
* wprowadzać loginów dla klientek
* budować „rozmów AI”
* komplikować UI
* rozszerzać scope bez zgody

---

## PODSUMOWANIE

Twoim zadaniem NIE jest:

> „zbudować aplikację rezerwacyjną”

Twoim zadaniem JEST:

> „zautomatyzować chaos zapisów na Facebooku w możliwie najprostszy sposób”


