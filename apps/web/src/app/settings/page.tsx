'use client';

// =============================================================================
// Settings Page
// =============================================================================

import { useEffect, useRef } from 'react';
import {
  Container,
  Title,
  Card,
  Text,
  Group,
  Stack,
  TextInput,
  Button,
  Switch,
  Divider,
  Alert,
  Paper,
  Skeleton,
  Badge,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconBrandFacebook,
  IconAlertCircle,
  IconCheck,
  IconSettings,
  IconBell,
  IconBuilding,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import { useAppStore } from '@/lib/store';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { setTenant } = useAppStore();

  const { data, isLoading, error } = useQuery({
    queryKey: ['tenant'],
    queryFn: apiClient.getTenant,
  });

  const tenantForm = useForm({
    initialValues: {
      name: '',
      address: '',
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

  // Track if forms have been initialized to prevent re-initialization
  const formsInitialized = useRef(false);

  // Update forms when data loads (only once)
  useEffect(() => {
    if (data?.tenant && !formsInitialized.current) {
      formsInitialized.current = true;
      tenantForm.setValues({
        name: data.tenant.name || '',
        address: data.tenant.address || '',
        google_maps_link: data.tenant.google_maps_link || '',
      });
      notificationsForm.setValues({
        confirmation: data.tenant.settings?.notifications?.confirmation ?? true,
        reminder24h: data.tenant.settings?.notifications?.reminder24h ?? true,
        reminder2h: data.tenant.settings?.notifications?.reminder2h ?? false,
        postVisit: data.tenant.settings?.notifications?.postVisit ?? false,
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
              <Button
                leftSection={<IconBrandFacebook size={16} />}
                color="blue"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => {
                  // TODO: Implement Facebook OAuth flow
                  notifications.show({
                    title: 'Info',
                    message: 'Funkcja w przygotowaniu - skonfiguruj Facebook App ID',
                    color: 'blue',
                  });
                }}
              >
                Połącz z Facebook
              </Button>
            </Stack>
          )}
        </Paper>
      </Stack>
    </Container>
  );
}
