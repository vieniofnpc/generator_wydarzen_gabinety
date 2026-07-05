'use client';

// =============================================================================
// Regulamin (Terms of Service) Page
// =============================================================================
//
// TODO przed publikacją: uzupełnić dane identyfikacyjne usługodawcy poniżej
// (nazwa firmy / imię i nazwisko przedsiębiorcy, adres siedziby, NIP) — patrz
// stałe COMPANY_* poniżej. Bez tego dokument nie jest wiążący prawnie i Meta
// może zakwestionować go w App Review jako niekompletny.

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

export default function RegulaminPage() {
  return (
    <Container size="md" py={{ base: 40, md: 60 }}>
      <Stack gap="xl">
        <Stack gap={4}>
          <Anchor component={Link} href="/" size="sm" c="dimmed">
            ← Wróć na stronę główną
          </Anchor>
          <Title order={1}>Regulamin świadczenia usług SlotBot</Title>
          <Text c="dimmed">Wersja obowiązująca od: {EFFECTIVE_DATE}</Text>
        </Stack>

        <Section title="§ 1 Postanowienia ogólne">
          <Text>
            1. Niniejszy Regulamin określa zasady i warunki korzystania z systemu SlotBot —
            aplikacji SaaS wspierającej salony kosmetyczne i gabinety („Salon”, „Usługobiorca”) w
            zarządzaniu rezerwacjami zabiegów, w tym w automatycznej obsłudze rezerwacji
            dokonywanych przez klientki Salonu za pośrednictwem komunikatora Facebook Messenger
            („Serwis”).
          </Text>
          <Text>
            2. Usługodawcą jest {COMPANY_NAME}, z siedzibą pod adresem {COMPANY_ADDRESS}, NIP:{' '}
            {COMPANY_NIP} („Usługodawca”). Kontakt z Usługodawcą we wszystkich sprawach
            związanych z Serwisem, w tym w sprawach danych osobowych oraz integracji z platformą
            Meta, możliwy jest pod adresem e-mail:{' '}
            <Anchor href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Anchor>.
          </Text>
          <Text>
            3. Korzystanie z Serwisu oznacza akceptację niniejszego Regulaminu w całości.
          </Text>
        </Section>

        <Section title="§ 2 Definicje">
          <List spacing="xs">
            <List.Item>
              <b>Serwis / System</b> — aplikacja SlotBot udostępniana przez Usługodawcę drogą
              elektroniczną (panel webowy oraz integracja z Facebook Messenger).
            </List.Item>
            <List.Item>
              <b>Usługobiorca / Salon</b> — przedsiębiorca prowadzący salon kosmetyczny, gabinet
              lub podobną działalność usługową, który zawarł umowę o korzystanie z Serwisu i
              posiada Konto.
            </List.Item>
            <List.Item>
              <b>Klientka</b> — osoba fizyczna korzystająca z komunikatora Facebook Messenger w
              celu umówienia wizyty w Salonie za pośrednictwem bota konwersacyjnego Serwisu.
            </List.Item>
            <List.Item>
              <b>Konto</b> — indywidualne konto Usługobiorcy w Serwisie, zabezpieczone loginem i
              hasłem.
            </List.Item>
            <List.Item>
              <b>Strona Facebook</b> — strona na Facebooku należąca do Usługobiorcy, którą
              Usługobiorca łączy z Serwisem w celu obsługi rezerwacji przez Messenger.
            </List.Item>
            <List.Item>
              <b>Platforma Meta</b> — Facebook Messenger Platform, Facebook Graph API oraz
              pozostałe usługi udostępniane przez Meta Platforms, Inc., z których korzysta Serwis
              w celu realizacji integracji z Messengerem.
            </List.Item>
          </List>
        </Section>

        <Section title="§ 3 Rodzaj i zakres świadczonych usług">
          <Text>
            1. Serwis umożliwia Usługobiorcy: zarządzanie katalogiem oferowanych usług/zabiegów,
            zarządzanie terminami (slotami) oraz rezerwacjami, automatyczną obsługę rezerwacji
            Klientek za pośrednictwem Facebook Messenger, generowanie treści postów na Facebooka
            oraz dostęp do podstawowych statystyk działalności.
          </Text>
          <Text>
            2. Obsługa rezerwacji przez Messenger realizowana jest przez w pełni zdeterminowanego
            bota konwersacyjnego, sterowanego wyłącznie predefiniowanymi przyciskami (quick
            replies / postbacki). Bot nie wykorzystuje przetwarzania języka naturalnego i nie
            odczytuje ani nie analizuje swobodnie wpisywanej treści wiadomości Klientek.
          </Text>
        </Section>

        <Section title="§ 4 Warunki korzystania z Serwisu">
          <Text>
            1. Warunkiem korzystania z pełnej funkcjonalności Serwisu jest posiadanie przez
            Usługobiorcę aktywnej Strony Facebook oraz konta Meta Business, a także spełnianie
            wymagań technicznych (przeglądarka internetowa z obsługą JavaScript, dostęp do
            internetu).
          </Text>
          <Text>
            2. Rejestracja Konta wymaga podania prawdziwych danych Usługobiorcy. Usługobiorca
            ponosi odpowiedzialność za prawdziwość i aktualność danych podanych w Serwisie, w tym
            danych o oferowanych zabiegach, cenach i adresie Salonu przekazywanych następnie
            Klientkom przez bota.
          </Text>
          <Text>
            3. Zabronione jest wykorzystywanie Serwisu w sposób niezgodny z prawem, w tym do
            wysyłania niezamówionych treści, spamu lub treści naruszających dobra osób trzecich.
          </Text>
        </Section>

        <Section title="§ 5 Integracja z Facebook Messenger i zgodność z zasadami Meta">
          <Text>
            1. Serwis korzysta z Facebook Messenger Platform udostępnianej przez Meta Platforms,
            Inc., aby umożliwić Klientkom Salonu rezerwację wizyt bezpośrednio w aplikacji
            Messenger, bez konieczności zakładania konta czy instalowania dodatkowej aplikacji.
          </Text>
          <Text>
            2. Połączenie Strony Facebook z Serwisem odbywa się poprzez autoryzację OAuth i wymaga
            przyznania uprawnień: <code>pages_show_list</code>, <code>pages_manage_metadata</code>
            {' '}oraz <code>pages_messaging</code>.
          </Text>
          <Text>3. Usługodawca zobowiązuje się przestrzegać Warunków Platformy Meta (Meta Platform Terms) oraz Zasad Messenger Platform (Messenger Platform Policy), w szczególności:</Text>
          <List spacing="xs">
            <List.Item>
              wiadomości do Klientek są wysyłane wyłącznie w związku z obsługą zainicjowanej przez
              nie rezerwacji (potwierdzenia rezerwacji, przypomnienia o wizycie, informacje o
              odwołaniu wizyty) w ramach dozwolonego standardowego okna obsługi wiadomości (24h)
              lub przy użyciu dozwolonych tagów wiadomości, gdy ma to zastosowanie;
            </List.Item>
            <List.Item>
              Serwis nie wysyła niezamówionych treści marketingowych lub reklamowych za
              pośrednictwem Messengera bez odrębnej, wyraźnej zgody Klientki;
            </List.Item>
            <List.Item>
              każda Klientka może w dowolnym momencie zakończyć interakcję z botem (blokując
              konwersację lub kontaktując się z Salonem bezpośrednio) bez żadnych opłat ani
              negatywnych konsekwencji;
            </List.Item>
            <List.Item>
              dane pozyskane za pośrednictwem Platformy Meta (identyfikator PSID, imię i nazwisko
              z profilu Messenger) są wykorzystywane wyłącznie w celu realizacji rezerwacji i nie
              są sprzedawane ani udostępniane osobom trzecim w celach innych niż realizacja
              Usługi;
            </List.Item>
            <List.Item>
              Usługodawca nie rości sobie żadnych praw do znaków towarowych Meta, Facebook ani
              Messenger.
            </List.Item>
          </List>
          <Text>
            4. Usługobiorca (Salon), którego Strona Facebook jest podłączona do Serwisu, ponosi
            odpowiedzialność za treści zabiegów, cen i informacji przekazywanych Klientkom za
            pośrednictwem bota oraz zobowiązuje się przestrzegać Zasad dla Stron Facebooka i
            Standardów Społeczności Meta w zakresie prowadzonej działalności.
          </Text>
          <Text>
            5. Odłączenie Strony Facebook w ustawieniach Serwisu lub cofnięcie uprawnień aplikacji
            w ustawieniach Facebooka powoduje natychmiastowe zaprzestanie działania integracji, a
            powiązany token dostępu jest trwale usuwany z systemów Usługodawcy.
          </Text>
          <Text>
            6. Usługobiorca oraz Klientka mogą w każdej chwili zażądać usunięcia danych
            przetwarzanych w związku z integracją Messenger, kontaktując się z Usługodawcą pod
            adresem e-mail wskazanym w § 1 ust. 2. Żądanie usunięcia danych realizowane jest w
            terminie 14 dni od jego otrzymania, zgodnie z zasadami opisanymi w Polityce
            Prywatności Serwisu.
          </Text>
          <Text>
            7. SlotBot jest produktem niezależnym i nie jest tworzony, sponsorowany, zarządzany
            ani popierany przez Meta Platforms, Inc.
          </Text>
        </Section>

        <Section title="§ 6 Dane osobowe">
          <Text>
            1. Administratorem danych osobowych Usługobiorcy (osoby zakładającej i korzystającej z
            Konta) jest Usługodawca.
          </Text>
          <Text>
            2. W odniesieniu do danych osobowych Klientek Salonu przetwarzanych w związku z
            obsługą rezerwacji przez Messenger, administratorem danych jest Usługobiorca (Salon),
            natomiast Usługodawca działa jako podmiot przetwarzający w rozumieniu art. 28
            Rozporządzenia RODO, przetwarzając dane wyłącznie na udokumentowane polecenie
            Usługobiorcy i w zakresie niezbędnym do świadczenia Usługi.
          </Text>
          <Text>
            3. Szczegółowe zasady przetwarzania danych osobowych, w tym kategorie danych, cele,
            okresy przechowywania oraz prawa osób, których dane dotyczą, opisane są w Polityce
            Prywatności Serwisu.
          </Text>
        </Section>

        <Section title="§ 7 Prawa własności intelektualnej">
          <Text>
            1. Wszelkie prawa do Serwisu, w tym do jego kodu, szablonów, znaków towarowych „SlotBot”
            oraz elementów graficznych, przysługują Usługodawcy.
          </Text>
          <Text>
            2. Korzystanie z Serwisu nie oznacza nabycia przez Usługobiorcę jakichkolwiek praw
            własności intelektualnej do Serwisu poza licencją na korzystanie z niego zgodnie z jego
            przeznaczeniem i niniejszym Regulaminem.
          </Text>
        </Section>

        <Section title="§ 8 Odpowiedzialność">
          <Text>
            1. Usługodawca dokłada starań, aby Serwis działał nieprzerwanie i bez błędów, jednak
            nie gwarantuje nieprzerwanej dostępności, w szczególności w przypadku awarii po
            stronie dostawców zewnętrznych (m.in. Meta Platforms, Inc., dostawcy hostingu i bazy
            danych) pozostających poza kontrolą Usługodawcy.
          </Text>
          <Text>
            2. Usługodawca nie ponosi odpowiedzialności za treści przekazywane Klientkom przez
            Usługobiorcę za pośrednictwem Serwisu.
          </Text>
          <Text>
            3. Odpowiedzialność Usługodawcy wobec Usługobiorcy z tytułu niewykonania lub
            nienależytego wykonania umowy o świadczenie Usług ograniczona jest do wysokości opłat
            uiszczonych przez Usługobiorcę za ostatnie 3 miesiące świadczenia Usługi, z
            wyłączeniem szkód wyrządzonych umyślnie.
          </Text>
        </Section>

        <Section title="§ 9 Reklamacje">
          <Text>
            1. Usługobiorca może zgłaszać reklamacje dotyczące działania Serwisu na adres e-mail
            wskazany w § 1 ust. 2, podając opis zgłaszanego problemu oraz dane kontaktowe.
          </Text>
          <Text>2. Reklamacje rozpatrywane są w terminie 14 dni roboczych od dnia ich otrzymania.</Text>
        </Section>

        <Section title="§ 10 Rozwiązanie umowy i usunięcie danych">
          <Text>
            1. Usługobiorca może wypowiedzieć umowę o świadczenie Usług w dowolnym momencie,
            usuwając Konto w Serwisie lub przesyłając stosowne oświadczenie na adres e-mail
            Usługodawcy.
          </Text>
          <Text>
            2. Po rozwiązaniu umowy dane Usługobiorcy oraz powiązane z nim dane Klientek (w tym
            historia rezerwacji) są usuwane lub anonimizowane w terminie 30 dni, z zastrzeżeniem
            obowiązków przechowywania danych wynikających z odrębnych przepisów prawa (np.
            podatkowych).
          </Text>
          <Text>
            3. Samo odłączenie integracji z Facebookiem nie jest równoznaczne z rozwiązaniem
            umowy o świadczenie Usług — w celu całkowitego usunięcia Konta i danych należy
            skontaktować się z Usługodawcą pod adresem wskazanym w § 1 ust. 2.
          </Text>
        </Section>

        <Section title="§ 11 Zmiany Regulaminu">
          <Text>
            1. Usługodawca zastrzega sobie prawo do zmiany Regulaminu z ważnych przyczyn, w tym
            zmiany zakresu Usług, zmiany przepisów prawa lub zmiany wymagań Platformy Meta.
          </Text>
          <Text>
            2. O zmianie Regulaminu Usługobiorcy zostaną poinformowani drogą elektroniczną z
            odpowiednim wyprzedzeniem przed jej wejściem w życie.
          </Text>
        </Section>

        <Section title="§ 12 Postanowienia końcowe">
          <Text>
            1. W sprawach nieuregulowanych niniejszym Regulaminem zastosowanie mają przepisy
            prawa polskiego, w szczególności Kodeksu cywilnego oraz ustawy o świadczeniu usług
            drogą elektroniczną.
          </Text>
          <Text>
            2. Regulamin jest dostępny nieodpłatnie na stronie internetowej Serwisu w formie
            umożliwiającej jego pobranie, utrwalenie i wydrukowanie.
          </Text>
          <Text>
            3. Facebook, Messenger oraz powiązane znaki towarowe są własnością Meta Platforms,
            Inc. SlotBot nie jest afiliowany z Meta Platforms, Inc.
          </Text>
        </Section>

        <Divider />
        <Text size="sm" c="dimmed">
          Pytania dotyczące Regulaminu prosimy kierować na adres{' '}
          <Anchor href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Anchor>.
        </Text>
      </Stack>
    </Container>
  );
}
