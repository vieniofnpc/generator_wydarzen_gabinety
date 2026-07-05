'use client';

// =============================================================================
// Polityka Prywatności (Privacy Policy) Page
// =============================================================================
//
// TODO przed publikacją: uzupełnić dane identyfikacyjne usługodawcy poniżej
// (nazwa firmy / imię i nazwisko przedsiębiorcy, adres siedziby, NIP) — patrz
// stałe COMPANY_* poniżej. Te same dane muszą być uzupełnione również w
// Regulaminie (apps/web/src/app/regulamin/page.tsx) — obydwa dokumenty
// odwołują się do tego samego Usługodawcy i muszą pozostać ze sobą spójne.

import Link from 'next/link';
import { Anchor, Container, Divider, List, Stack, Text, Title } from '@mantine/core';

const COMPANY_NAME = '[Nazwa firmy / imię i nazwisko przedsiębiorcy — do uzupełnienia]';
const COMPANY_ADDRESS = '[Adres siedziby — do uzupełnienia]';
const COMPANY_NIP = '[NIP — do uzupełnienia]';
const CONTACT_EMAIL = 'kontakt@slotbot.pl';
const EFFECTIVE_DATE = '5 lipca 2026 r.';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack gap="sm">
      <Title order={2} size="h3">
        {title}
      </Title>
      <Stack gap="xs">{children}</Stack>
    </Stack>
  );
}

export default function PolitykaPrywatnosciPage() {
  return (
    <Container size="md" py={{ base: 40, md: 60 }}>
      <Stack gap="xl">
        <Stack gap={4}>
          <Anchor component={Link} href="/" size="sm" c="dimmed">
            ← Wróć na stronę główną
          </Anchor>
          <Title order={1}>Polityka prywatności SlotBot</Title>
          <Text c="dimmed">Wersja obowiązująca od: {EFFECTIVE_DATE}</Text>
        </Stack>

        <Section title="§ 1 Postanowienia ogólne">
          <Text>
            1. Niniejsza Polityka Prywatności opisuje zasady przetwarzania danych osobowych w
            związku z korzystaniem z systemu SlotBot — aplikacji SaaS wspierającej salony
            kosmetyczne i gabinety („Salon”, „Usługobiorca”) w zarządzaniu rezerwacjami zabiegów,
            w tym w automatycznej obsłudze rezerwacji dokonywanych przez klientki Salonu za
            pośrednictwem komunikatora Facebook Messenger („Serwis”).
          </Text>
          <Text>
            2. Administratorem danych osobowych w zakresie opisanym w § 5 ust. 1 poniżej jest{' '}
            {COMPANY_NAME}, z siedzibą pod adresem {COMPANY_ADDRESS}, NIP: {COMPANY_NIP}
            {' '}(„Usługodawca”). Kontakt z Usługodawcą we wszystkich sprawach dotyczących
            przetwarzania danych osobowych możliwy jest pod adresem e-mail:{' '}
            <Anchor href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Anchor>.
          </Text>
          <Text>
            3. Pojęcia pisane wielką literą (Serwis, Usługobiorca, Klientka, Konto, Strona
            Facebook, Platforma Meta) mają znaczenie nadane im w{' '}
            <Anchor component={Link} href="/regulamin">
              Regulaminie świadczenia usług SlotBot
            </Anchor>
            . Niniejsza Polityka Prywatności stanowi uzupełnienie Regulaminu w zakresie zasad
            przetwarzania danych osobowych.
          </Text>
        </Section>

        <Section title="§ 2 Jakie dane przetwarzamy">
          <Text>1. W związku z korzystaniem z Serwisu przetwarzane są następujące kategorie danych:</Text>
          <List spacing="xs">
            <List.Item>
              <b>Dane Usługobiorcy (Konto)</b> — adres e-mail, hasło (przechowywane w formie
              zahaszowanej przez dostawcę usług uwierzytelniania), nazwa Salonu, adres Salonu,
              link do lokalizacji Google Maps, ustawienia powiadomień i treści wiadomości bota.
            </List.Item>
            <List.Item>
              <b>Dane Klientek pozyskiwane przez Facebook Messenger</b> — identyfikator PSID
              (Page-Scoped ID, unikalny dla połączenia danej osoby ze Stroną Facebook Salonu),
              imię z profilu Messenger, a także opcjonalnie numer telefonu i adres e-mail, jeśli
              Klientka sama je poda. Dodatkowo: historia rezerwacji (wybrany zabieg, termin,
              status), stan bieżącej rozmowy z botem.
            </List.Item>
            <List.Item>
              <b>Dane techniczne integracji z Facebookiem</b> — token dostępu do Strony Facebook
              Usługobiorcy (przechowywany wyłącznie w formie zaszyfrowanej, algorytmem
              AES-256-GCM, i wykorzystywany jedynie do wysyłania wiadomości w imieniu Salonu).
            </List.Item>
            <List.Item>
              <b>Dane logowania i sesji</b> — pliki cookie / dane w local storage niezbędne do
              utrzymania sesji zalogowanego Usługobiorcy w panelu Serwisu (dostawca usługi
              uwierzytelniania: Supabase).
            </List.Item>
            <List.Item>
              <b>Dziennik aktywności (logi)</b> — zdarzenia takie jak utworzenie/anulowanie
              rezerwacji, wysłanie przypomnienia, utworzenie Klientki — wykorzystywane do
              zapewnienia poprawności działania Serwisu, rozliczalności i statystyk Usługobiorcy.
            </List.Item>
          </List>
          <Text>
            2. Serwis nie wykorzystuje przetwarzania języka naturalnego ani analizy treści
            swobodnie wpisywanych wiadomości Klientek — bot Messenger działa wyłącznie w oparciu o
            predefiniowane przyciski (quick replies / postbacki), zgodnie z § 3 ust. 2 Regulaminu.
          </Text>
        </Section>

        <Section title="§ 3 Cele i podstawy prawne przetwarzania">
          <List spacing="xs">
            <List.Item>
              <b>Świadczenie Usługi i obsługa Konta Usługobiorcy</b> — art. 6 ust. 1 lit. b) RODO
              (niezbędność do wykonania umowy o świadczenie Usług).
            </List.Item>
            <List.Item>
              <b>Obsługa rezerwacji Klientek przez Messenger</b> (tworzenie, potwierdzanie,
              odwoływanie rezerwacji, wysyłka przypomnień) — realizowana na zlecenie i w imieniu
              Usługobiorcy (Salonu), na zasadach opisanych w § 5 poniżej.
            </List.Item>
            <List.Item>
              <b>Zapewnienie bezpieczeństwa Serwisu i rozliczalności</b> (dziennik aktywności,
              zapobieganie nadużyciom) — art. 6 ust. 1 lit. f) RODO (prawnie uzasadniony interes
              Usługodawcy).
            </List.Item>
            <List.Item>
              <b>Obsługa zgłoszeń i reklamacji</b> — art. 6 ust. 1 lit. b) i c) RODO (wykonanie
              umowy oraz obowiązki prawne, np. rękojmia).
            </List.Item>
            <List.Item>
              <b>Ewentualne dochodzenie lub obrona przed roszczeniami</b> — art. 6 ust. 1 lit. f)
              RODO (prawnie uzasadniony interes).
            </List.Item>
          </List>
        </Section>

        <Section title="§ 4 Dobrowolność podania danych">
          <Text>
            1. Podanie danych przez Usługobiorcę przy rejestracji Konta jest dobrowolne, lecz
            niezbędne do zawarcia i wykonania umowy o świadczenie Usług — bez ich podania
            założenie Konta nie jest możliwe.
          </Text>
          <Text>
            2. Podanie danych przez Klientkę w rozmowie z botem Messenger (poza danymi
            udostępnianymi automatycznie przez Platformę Meta, jak PSID i imię) jest dobrowolne.
            Brak podania numeru telefonu lub adresu e-mail nie uniemożliwia dokonania rezerwacji,
            może jednak ograniczyć możliwość kontaktu Salonu z Klientką w inny sposób niż
            Messenger.
          </Text>
        </Section>

        <Section title="§ 5 Administrator a podmiot przetwarzający">
          <Text>
            1. W odniesieniu do danych Usługobiorcy (danych Konta) administratorem danych
            osobowych jest Usługodawca.
          </Text>
          <Text>
            2. W odniesieniu do danych osobowych Klientek Salonu przetwarzanych w związku z
            obsługą rezerwacji przez Messenger administratorem danych jest Usługobiorca (Salon), a
            Usługodawca działa jako podmiot przetwarzający w rozumieniu art. 28 RODO, przetwarzając
            te dane wyłącznie na udokumentowane polecenie Usługobiorcy i w zakresie niezbędnym do
            świadczenia Usługi — zgodnie z § 6 Regulaminu. Wszelkie żądania Klientek dotyczące ich
            danych osobowych Usługodawca kieruje odpowiednio do Usługobiorcy albo realizuje je w
            jego imieniu na zasadach opisanych w § 8 poniżej.
          </Text>
        </Section>

        <Section title="§ 6 Odbiorcy danych i integracja z Facebook Messenger">
          <Text>1. Dane osobowe mogą być powierzane następującym kategoriom odbiorców, wyłącznie w zakresie niezbędnym do świadczenia Usługi:</Text>
          <List spacing="xs">
            <List.Item>
              <b>Dostawca bazy danych i uwierzytelniania</b> (Supabase) — przechowywanie danych
              Konta, danych Klientek, historii rezerwacji oraz obsługa logowania Usługobiorcy.
            </List.Item>
            <List.Item>
              <b>Dostawca hostingu</b> (Vercel) — hosting panelu Serwisu oraz API.
            </List.Item>
            <List.Item>
              <b>Meta Platforms, Inc.</b> — w zakresie niezbędnym do działania integracji z
              Facebook Messenger (wysyłka i odbiór wiadomości, dane profilu Messenger Klientki).
              Korzystanie z Platformy Meta podlega również polityce prywatności Meta.
            </List.Item>
          </List>
          <Text>
            2. Dane pozyskane za pośrednictwem Platformy Meta (identyfikator PSID, imię z profilu
            Messenger) są wykorzystywane wyłącznie w celu realizacji rezerwacji i nie są
            sprzedawane ani udostępniane osobom trzecim w celach innych niż realizacja Usługi,
            zgodnie z § 5 ust. 3 Regulaminu.
          </Text>
          <Text>
            3. Część odbiorców wskazanych powyżej może przetwarzać dane na serwerach zlokalizowanych
            poza Europejskim Obszarem Gospodarczym. W takich przypadkach przekazanie danych odbywa
            się w oparciu o odpowiednie zabezpieczenia prawne przewidziane przez RODO, w
            szczególności standardowe klauzule umowne.
          </Text>
        </Section>

        <Section title="§ 7 Okres przechowywania danych">
          <List spacing="xs">
            <List.Item>
              Dane Konta Usługobiorcy — przez cały okres obowiązywania umowy o świadczenie Usług, a
              po jej rozwiązaniu usuwane lub anonimizowane w terminie 30 dni, zgodnie z § 10 ust. 2
              Regulaminu, z zastrzeżeniem obowiązków wynikających z przepisów prawa (np.
              podatkowych).
            </List.Item>
            <List.Item>
              Dane Klientek i historia rezerwacji — przez okres świadczenia Usługi na rzecz
              danego Usługobiorcy, a w przypadku żądania usunięcia danych przez Klientkę lub
              Usługobiorcę — w terminie 14 dni od otrzymania żądania, zgodnie z § 5 ust. 6
              Regulaminu.
            </List.Item>
            <List.Item>
              Dziennik aktywności (logi) — przez okres 12 miesięcy od dnia zdarzenia, po którym
              wpisy są trwale usuwane w ramach automatycznego czyszczenia danych.
            </List.Item>
          </List>
        </Section>

        <Section title="§ 8 Prawa osób, których dane dotyczą">
          <Text>Każdej osobie, której dane dotyczą, przysługuje prawo do:</Text>
          <List spacing="xs">
            <List.Item>dostępu do swoich danych oraz uzyskania ich kopii,</List.Item>
            <List.Item>sprostowania (poprawienia) danych,</List.Item>
            <List.Item>usunięcia danych („prawo do bycia zapomnianym”),</List.Item>
            <List.Item>ograniczenia przetwarzania,</List.Item>
            <List.Item>przenoszenia danych,</List.Item>
            <List.Item>wniesienia sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie,</List.Item>
            <List.Item>
              wniesienia skargi do organu nadzorczego — Prezesa Urzędu Ochrony Danych Osobowych
              (PUODO).
            </List.Item>
          </List>
          <Text>
            2. W celu skorzystania z powyższych praw należy skontaktować się z Usługodawcą pod
            adresem e-mail wskazanym w § 1 ust. 2. Klientki Messenger mogą również zgłosić żądanie
            bezpośrednio do Salonu, z którym prowadziły korespondencję. Żądania dotyczące danych
            Klientek pozyskanych przez Messenger są realizowane w terminie 14 dni, zgodnie z § 7
            powyżej i § 5 ust. 6 Regulaminu.
          </Text>
        </Section>

        <Section title="§ 9 Bezpieczeństwo danych">
          <Text>
            1. Token dostępu do Strony Facebook Usługobiorcy jest przechowywany wyłącznie w
            postaci zaszyfrowanej (AES-256-GCM) i nigdy nie jest ujawniany w panelu Serwisu ani w
            odpowiedziach API.
          </Text>
          <Text>
            2. Dostęp do danych poszczególnych Usługobiorców w bazie danych jest ograniczony
            mechanizmami izolacji na poziomie wiersza (Row-Level Security) — dane jednego Salonu
            nie są widoczne dla innych Usługobiorców Serwisu.
          </Text>
          <Text>
            3. Komunikacja z Serwisem odbywa się z wykorzystaniem szyfrowanego połączenia (HTTPS),
            a autentyczność wiadomości przychodzących z Platformy Meta jest każdorazowo
            weryfikowana kryptograficznie.
          </Text>
        </Section>

        <Section title="§ 10 Pliki cookies i technologie podobne">
          <Text>
            1. Serwis wykorzystuje pliki cookie oraz mechanizmy local storage niezbędne do
            utrzymania sesji zalogowanego Usługobiorcy oraz zapamiętania preferencji wyświetlania
            (np. wybranego motywu jasny/ciemny). Są to wyłącznie cookies niezbędne do działania
            Serwisu — Serwis nie wykorzystuje cookies analitycznych ani reklamowych osób trzecich.
          </Text>
          <Text>
            2. Publiczna strona internetowa Serwisu może ładować skrypt Facebook SDK w celu
            obsługi procesu łączenia Strony Facebook z Kontem Usługobiorcy — w tym zakresie
            zastosowanie mają również zasady prywatności Meta Platforms, Inc.
          </Text>
        </Section>

        <Section title="§ 11 Zmiany Polityki Prywatności">
          <Text>
            1. Usługodawca zastrzega sobie prawo do zmiany niniejszej Polityki Prywatności, w
            szczególności w związku ze zmianą przepisów prawa, zakresu Usług lub wymagań Platformy
            Meta.
          </Text>
          <Text>
            2. O istotnych zmianach Polityki Prywatności Usługobiorcy zostaną poinformowani drogą
            elektroniczną z odpowiednim wyprzedzeniem przed ich wejściem w życie, analogicznie do
            trybu zmian Regulaminu opisanego w § 11 Regulaminu.
          </Text>
        </Section>

        <Section title="§ 12 Postanowienia końcowe">
          <Text>
            1. W sprawach nieuregulowanych niniejszą Polityką Prywatności zastosowanie mają
            przepisy Rozporządzenia RODO oraz ustawy o ochronie danych osobowych.
          </Text>
          <Text>
            2. Niniejsza Polityka Prywatności stanowi integralne uzupełnienie{' '}
            <Anchor component={Link} href="/regulamin">
              Regulaminu świadczenia usług SlotBot
            </Anchor>
            .
          </Text>
        </Section>

        <Divider />
        <Text size="sm" c="dimmed">
          Pytania dotyczące Polityki Prywatności prosimy kierować na adres{' '}
          <Anchor href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Anchor>.
        </Text>
      </Stack>
    </Container>
  );
}
