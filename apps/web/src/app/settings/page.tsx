'use client';

// =============================================================================
// Settings Page
// =============================================================================

import { useEffect, useRef, useState } from 'react';
import {
  Container,
  Title,
  Text,
  Group,
  Stack,
  TextInput,
  NumberInput,
  Button,
  Switch,
  Alert,
  Paper,
  Skeleton,
  Badge,
  Modal,
  Radio,
  Loader,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconBrandFacebook,
  IconAlertCircle,
  IconCheck,
  IconBell,
  IconBuilding,
  IconRepeat,
  IconCreditCard,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { useFacebookSDK } from '@/hooks/useFacebookSDK';

interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
  category: string;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { setTenant } = useAppStore();
  const { isLoaded: fbLoaded, isLoading: fbLoading, error: fbError, login: fbLogin } = useFacebookSDK();

  // State for page selection modal
  const [showPageModal, setShowPageModal] = useState(false);
  const [availablePages, setAvailablePages] = useState<FacebookPage[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['tenant'],
    queryFn: apiClient.getTenant,
  });

  const tenantForm = useForm({
    initialValues: {
      name: '',
      address: '',
      phone: '',
      google_maps_link: '',
    },
  });

  const notificationsForm = useForm({
    initialValues: {
      confirmation: true,
      reminder24h: true,
      reminder2h: false,
      postVisit: false,
    },
  });

  const schedulingForm = useForm({
    initialValues: {
      generationHorizonWeeks: 8,
    },
  });

  // Optional online payment: the salon's own IBAN is required to switch it on
  const paymentsForm = useForm({
    initialValues: {
      enabled: false,
      iban: '',
      holderName: '',
    },
    validate: {
      iban: (value, values) => {
        const iban = value.replace(/\s+/g, '').toUpperCase();
        if (iban === '') return values.enabled ? 'Podaj numer konta' : null;
        return /^PL\d{26}$/.test(iban) ? null : 'Nieprawidłowy numer konta (PL + 26 cyfr)';
      },
      holderName: (value, values) =>
        values.enabled && value.trim() === '' ? 'Podaj nazwę właściciela konta' : null,
    },
  });

  // Track if forms have been initialized to prevent re-initialization
  const formsInitialized = useRef(false);

  // Update forms when data loads (only once)
  useEffect(() => {
    if (data?.tenant && !formsInitialized.current) {
      formsInitialized.current = true;
      tenantForm.setValues({
        name: data.tenant.name || '',
        address: data.tenant.address || '',
        phone: data.tenant.phone || '',
        google_maps_link: data.tenant.google_maps_link || '',
      });
      notificationsForm.setValues({
        confirmation: data.tenant.settings?.notifications?.confirmation ?? true,
        reminder24h: data.tenant.settings?.notifications?.reminder24h ?? true,
        reminder2h: data.tenant.settings?.notifications?.reminder2h ?? false,
        postVisit: data.tenant.settings?.notifications?.postVisit ?? false,
      });
      schedulingForm.setValues({
        generationHorizonWeeks: data.tenant.settings?.scheduling?.generationHorizonWeeks ?? 8,
      });
      paymentsForm.setValues({
        enabled: data.tenant.settings?.payments?.enabled ?? false,
        iban: data.tenant.settings?.payments?.iban ?? '',
        holderName: data.tenant.settings?.payments?.holderName ?? '',
      });
    }
  }, [data]);

  const updateTenantMutation = useMutation({
    mutationFn: apiClient.updateTenant,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      setTenant({
        id: data.tenant.id,
        name: data.tenant.name,
        fb_connected: data.tenant.fb_connected,
      });
      notifications.show({
        title: 'Sukces',
        message: 'Ustawienia zostały zapisane',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zapisać ustawień',
        color: 'red',
      });
    },
  });

  const updateNotificationsMutation = useMutation({
    mutationFn: apiClient.updateNotifications,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      notifications.show({
        title: 'Sukces',
        message: 'Ustawienia powiadomień zostały zapisane',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zapisać ustawień',
        color: 'red',
      });
    },
  });

  const updateSchedulingMutation = useMutation({
    mutationFn: apiClient.updateScheduling,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      notifications.show({
        title: 'Sukces',
        message: 'Ustawienia grafiku zostały zapisane',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zapisać ustawień',
        color: 'red',
      });
    },
  });

  const updatePaymentsMutation = useMutation({
    mutationFn: apiClient.updatePayments,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      notifications.show({
        title: 'Sukces',
        message: 'Ustawienia płatności zostały zapisane',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zapisać ustawień',
        color: 'red',
      });
    },
  });

  const connectFacebookMutation = useMutation({
    mutationFn: ({ accessToken, pageId }: { accessToken: string; pageId: string }) =>
      apiClient.connectFacebook(accessToken, pageId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      setTenant({
        id: data!.tenant.id,
        name: data!.tenant.name,
        fb_connected: true,
      });
      setShowPageModal(false);
      setAvailablePages([]);
      setSelectedPageId(null);
      notifications.show({
        title: 'Sukces! 🎉',
        message: 'Strona Facebook została połączona. Bot Messenger jest teraz aktywny!',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się połączyć z Facebookiem',
        color: 'red',
      });
    },
  });

  const disconnectFacebookMutation = useMutation({
    mutationFn: apiClient.disconnectFacebook,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
      setTenant({
        id: data!.tenant.id,
        name: data!.tenant.name,
        fb_connected: false,
      });
      notifications.show({
        title: 'Sukces',
        message: 'Facebook został odłączony',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się odłączyć Facebooka',
        color: 'red',
      });
    },
  });

  // Handle Facebook login button click
  const handleFacebookConnect = async () => {
    if (!fbLoaded) {
      notifications.show({
        title: 'Błąd',
        message: 'Facebook SDK nie jest jeszcze załadowane. Spróbuj ponownie za chwilę.',
        color: 'red',
      });
      return;
    }

    try {
      setIsConnecting(true);
      const { pages } = await fbLogin();

      if (pages.length === 1) {
        // Only one page - connect directly
        const page = pages[0];
        connectFacebookMutation.mutate({
          accessToken: page.access_token,
          pageId: page.id,
        });
      } else {
        // Multiple pages - show selection modal
        setAvailablePages(pages);
        setSelectedPageId(pages[0].id);
        setShowPageModal(true);
      }
    } catch (err) {
      // Error already shown by hook
    } finally {
      setIsConnecting(false);
    }
  };

  // Handle page selection confirmation
  const handlePageSelect = () => {
    const selectedPage = availablePages.find((p) => p.id === selectedPageId);
    if (!selectedPage) return;

    connectFacebookMutation.mutate({
      accessToken: selectedPage.access_token,
      pageId: selectedPage.id,
    });
  };

  if (error) {
    return (
      <Container size="md" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować ustawień
        </Alert>
      </Container>
    );
  }

  return (
    <Container size="md" py="xl">
      <Stack gap="xl">
        <div>
          <Title order={1}>Ustawienia ⚙️</Title>
          <Text c="dimmed" mt="xs">
            Konfiguracja Twojego salonu
          </Text>
        </div>

        {/* Salon Info */}
        <Paper withBorder p="lg" radius="md">
          <Group mb="md">
            <IconBuilding size={20} />
            <Title order={3}>Dane salonu</Title>
          </Group>

          {isLoading ? (
            <Stack gap="md">
              <Skeleton height={40} />
              <Skeleton height={40} />
              <Skeleton height={40} />
            </Stack>
          ) : (
            <form
              onSubmit={tenantForm.onSubmit((values) =>
                updateTenantMutation.mutate(values)
              )}
            >
              <Stack>
                <TextInput
                  label="Nazwa salonu"
                  placeholder="Np. Studio Urody Anna"
                  {...tenantForm.getInputProps('name')}
                />

                <TextInput
                  label="Adres"
                  placeholder="ul. Przykładowa 123, Warszawa"
                  {...tenantForm.getInputProps('address')}
                />

                <TextInput
                  label="Telefon kontaktowy"
                  description="Bot poda ten numer klientkom, gdy nie ma wolnych terminów"
                  placeholder="+48 123 456 789"
                  {...tenantForm.getInputProps('phone')}
                />

                <TextInput
                  label="Link do Google Maps"
                  placeholder="https://maps.google.com/..."
                  {...tenantForm.getInputProps('google_maps_link')}
                />

                <Button
                  type="submit"
                  loading={updateTenantMutation.isPending}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Zapisz zmiany
                </Button>
              </Stack>
            </form>
          )}
        </Paper>

        {/* Notifications */}
        <Paper withBorder p="lg" radius="md">
          <Group mb="md">
            <IconBell size={20} />
            <Title order={3}>Powiadomienia</Title>
          </Group>

          {isLoading ? (
            <Stack gap="md">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} height={30} />
              ))}
            </Stack>
          ) : (
            <form
              onSubmit={notificationsForm.onSubmit((values) =>
                updateNotificationsMutation.mutate(values)
              )}
            >
              <Stack>
                <Switch
                  label="Potwierdzenie rezerwacji"
                  description="Wyślij wiadomość po zarezerwowaniu wizyty"
                  {...notificationsForm.getInputProps('confirmation', { type: 'checkbox' })}
                />

                <Switch
                  label="Przypomnienie 24h przed"
                  description="Wyślij przypomnienie dzień przed wizytą"
                  {...notificationsForm.getInputProps('reminder24h', { type: 'checkbox' })}
                />

                <Switch
                  label="Przypomnienie 2h przed"
                  description="Wyślij przypomnienie 2 godziny przed wizytą"
                  {...notificationsForm.getInputProps('reminder2h', { type: 'checkbox' })}
                />

                <Switch
                  label="Wiadomość po wizycie"
                  description="Wyślij wiadomość po zakończeniu wizyty"
                  {...notificationsForm.getInputProps('postVisit', { type: 'checkbox' })}
                />

                <Button
                  type="submit"
                  loading={updateNotificationsMutation.isPending}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Zapisz ustawienia
                </Button>
              </Stack>
            </form>
          )}
        </Paper>

        {/* Recurring schedule generation */}
        <Paper withBorder p="lg" radius="md">
          <Group mb="md">
            <IconRepeat size={20} />
            <Title order={3}>Cykliczny grafik</Title>
          </Group>

          {isLoading ? (
            <Skeleton height={40} />
          ) : (
            <form
              onSubmit={schedulingForm.onSubmit((values) =>
                updateSchedulingMutation.mutate(values)
              )}
            >
              <Stack>
                <NumberInput
                  label="Horyzont generowania terminów (tygodnie)"
                  description="Jak daleko w przód system ma automatycznie generować terminy z cyklicznych szablonów grafiku"
                  min={1}
                  max={26}
                  {...schedulingForm.getInputProps('generationHorizonWeeks')}
                />

                <Button
                  type="submit"
                  loading={updateSchedulingMutation.isPending}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Zapisz ustawienia
                </Button>
              </Stack>
            </form>
          )}
        </Paper>

        {/* Optional online payment before the visit */}
        <Paper withBorder p="lg" radius="md">
          <Group mb="md">
            <IconCreditCard size={20} />
            <Title order={3}>Płatności online</Title>
          </Group>

          {isLoading ? (
            <Skeleton height={40} />
          ) : (
            <form
              onSubmit={paymentsForm.onSubmit((values) =>
                updatePaymentsMutation.mutate({
                  enabled: values.enabled,
                  iban: values.iban.replace(/\s+/g, '').toUpperCase(),
                  holderName: values.holderName.trim(),
                })
              )}
            >
              <Stack>
                <Text size="sm" c="dimmed">
                  Klientka może opłacić całą cenę zabiegu z góry (BLIK, karta, Google Pay, Apple Pay).
                  Płatność jest opcjonalna: wizyta jest rezerwowana tak samo, a niezapłaconą
                  rezerwację klientka reguluje na miejscu. Środki trafiają na Twoje konto.
                </Text>

                <Switch
                  label="Pozwól klientkom płacić online przed wizytą"
                  {...paymentsForm.getInputProps('enabled', { type: 'checkbox' })}
                />

                <TextInput
                  label="Numer konta (IBAN)"
                  placeholder="PL00 0000 0000 0000 0000 0000 0000"
                  {...paymentsForm.getInputProps('iban')}
                />

                <TextInput
                  label="Właściciel konta"
                  description="Imię i nazwisko lub nazwa firmy"
                  {...paymentsForm.getInputProps('holderName')}
                />

                <Button
                  type="submit"
                  loading={updatePaymentsMutation.isPending}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Zapisz ustawienia
                </Button>
              </Stack>
            </form>
          )}
        </Paper>

        {/* Facebook Connection */}
        <Paper withBorder p="lg" radius="md">
          <Group mb="md">
            <IconBrandFacebook size={20} color="var(--mantine-color-blue-6)" />
            <Title order={3}>Połączenie z Facebook</Title>
          </Group>

          {isLoading ? (
            <Skeleton height={60} />
          ) : data?.tenant.fb_connected ? (
            <Stack>
              <Group>
                <Badge color="green" variant="light" leftSection={<IconCheck size={12} />}>
                  Połączono
                </Badge>
                <Text size="sm" c="dimmed">
                  Strona ID: {data.tenant.fb_page_id}
                </Text>
              </Group>
              <Text size="sm" c="dimmed">
                Bot Messenger jest aktywny i przyjmuje rezerwacje.
              </Text>
              <Button
                color="red"
                variant="light"
                onClick={() => disconnectFacebookMutation.mutate()}
                loading={disconnectFacebookMutation.isPending}
                style={{ alignSelf: 'flex-start' }}
              >
                Odłącz Facebook
              </Button>
            </Stack>
          ) : (
            <Stack>
              <Alert color="yellow" variant="light">
                <Text size="sm">
                  Połącz swoją stronę Facebook, aby klientki mogły rezerwować przez Messenger.
                </Text>
              </Alert>

              {fbError && (
                <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />}>
                  {fbError}
                </Alert>
              )}

              <Button
                leftSection={fbLoading || isConnecting ? <Loader size={16} color="white" /> : <IconBrandFacebook size={16} />}
                color="blue"
                style={{ alignSelf: 'flex-start' }}
                onClick={handleFacebookConnect}
                loading={connectFacebookMutation.isPending}
                disabled={!fbLoaded || fbLoading || isConnecting}
              >
                {!fbLoaded ? 'Ładowanie...' : 'Połącz z Facebook'}
              </Button>

              <Text size="xs" c="dimmed">
                Wymagane uprawnienia: zarządzanie wiadomościami strony, odczyt informacji o stronie.
              </Text>
            </Stack>
          )}
        </Paper>
      </Stack>

      {/* Page Selection Modal */}
      <Modal
        opened={showPageModal}
        onClose={() => setShowPageModal(false)}
        title="Wybierz stronę Facebook"
        centered
      >
        <Stack>
          <Text size="sm" c="dimmed">
            Wybierz stronę, którą chcesz połączyć z botem rezerwacji:
          </Text>

          <Radio.Group
            value={selectedPageId || ''}
            onChange={setSelectedPageId}
          >
            <Stack gap="sm">
              {availablePages.map((page) => (
                <Radio
                  key={page.id}
                  value={page.id}
                  label={
                    <div>
                      <Text size="sm" fw={500}>{page.name}</Text>
                      <Text size="xs" c="dimmed">{page.category}</Text>
                    </div>
                  }
                />
              ))}
            </Stack>
          </Radio.Group>

          <Group justify="flex-end" mt="md">
            <Button variant="light" onClick={() => setShowPageModal(false)}>
              Anuluj
            </Button>
            <Button
              onClick={handlePageSelect}
              loading={connectFacebookMutation.isPending}
              disabled={!selectedPageId}
            >
              Połącz wybraną stronę
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  );
}
