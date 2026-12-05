'use client';

// =============================================================================
// Waitlist (Lista oczekujących) Page
// Klientki, które zapisały się na powiadomienie o wolnym terminie
// =============================================================================

import { useState } from 'react';
import {
  Container,
  Title,
  Card,
  Text,
  Group,
  Stack,
  Badge,
  Button,
  Tabs,
  Alert,
  Skeleton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { IconAlertCircle, IconBellRinging } from '@tabler/icons-react';
import { apiClient } from '@/lib/api';

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  WAITING: { label: 'Czeka', color: 'blue' },
  NOTIFIED: { label: 'Powiadomiona', color: 'green' },
  EXPIRED: { label: 'Okno wygasło', color: 'orange' },
  CONTACTED: { label: 'Skontaktowano się', color: 'teal' },
  CANCELLED: { label: 'Anulowano', color: 'gray' },
};

const TABS = [
  { value: 'WAITING', label: 'Czekają' },
  { value: 'EXPIRED', label: 'Okno wygasło' },
  { value: 'NOTIFIED', label: 'Powiadomione' },
  { value: 'CLOSED', label: 'Zamknięte' },
];

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function WindowInfo({ entry }: { entry: any }) {
  const expires = new Date(entry.window_expires_at).getTime();
  if (entry.status === 'WAITING') {
    const hoursLeft = Math.max(0, Math.round((expires - Date.now()) / 3600000));
    return (
      <Text size="sm" c="dimmed">
        Bot może jeszcze napisać do niej przez ok. {hoursLeft} h (do {formatDateTime(entry.window_expires_at)})
      </Text>
    );
  }
  if (entry.status === 'EXPIRED') {
    return (
      <Text size="sm" c="orange">
        Bot nie może już do niej napisać. Skontaktuj się z nią sam(a), gdy pojawi się termin.
      </Text>
    );
  }
  return null;
}

export default function WaitlistPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<string>('WAITING');

  const { data, isLoading, error } = useQuery({
    queryKey: ['waitlist'],
    queryFn: () => apiClient.getWaitlist(),
    refetchInterval: 60000,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'CONTACTED' | 'CANCELLED' }) =>
      apiClient.updateWaitlistEntry(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
    },
    onError: (err) => {
      notifications.show({
        title: 'Błąd',
        message: err instanceof Error ? err.message : 'Nie udało się zapisać zmiany',
        color: 'red',
      });
    },
  });

  const entries: any[] = data?.entries ?? [];
  const visible = entries.filter((e) =>
    tab === 'CLOSED' ? ['CONTACTED', 'CANCELLED'].includes(e.status) : e.status === tab
  );
  const counts = (value: string) =>
    entries.filter((e) =>
      value === 'CLOSED' ? ['CONTACTED', 'CANCELLED'].includes(e.status) : e.status === value
    ).length;

  if (error) {
    return (
      <Container size="md" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować listy oczekujących
        </Alert>
      </Container>
    );
  }

  return (
    <Container size="md" py="md">
      <Group justify="space-between" mb="xs">
        <Title order={2}>Lista oczekujących</Title>
      </Group>
      <Text c="dimmed" size="sm" mb="md">
        Klientki, które zapisały się w Messengerze na powiadomienie o wolnym terminie.
        Messenger pozwala botowi napisać do nich pierwszemu tylko przez 24 godziny od ich ostatniej
        wiadomości. Gdy to okno się zamknie, kontakt z klientką zostaje po Twojej stronie.
      </Text>

      <Tabs value={tab} onChange={(v) => setTab(v ?? 'WAITING')} mb="md">
        <Tabs.List>
          {TABS.map((t) => (
            <Tabs.Tab key={t.value} value={t.value}>
              {t.label} ({counts(t.value)})
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>

      {isLoading ? (
        <Stack>
          <Skeleton height={90} />
          <Skeleton height={90} />
        </Stack>
      ) : visible.length === 0 ? (
        <Alert icon={<IconBellRinging size={16} />} color="gray" title="Brak wpisów">
          Nikt jeszcze nie zapisał się na powiadomienie w tej kategorii.
        </Alert>
      ) : (
        <Stack>
          {visible.map((entry) => {
            const status = STATUS_LABELS[entry.status] ?? { label: entry.status, color: 'gray' };
            const open = ['WAITING', 'EXPIRED', 'NOTIFIED'].includes(entry.status);
            return (
              <Card key={entry.id} withBorder padding="md">
                <Group justify="space-between" align="flex-start">
                  <Stack gap={2}>
                    <Group gap="xs">
                      <Text fw={600}>{entry.customer?.first_name ?? 'Klientka'}</Text>
                      <Badge color={status.color} variant="light">
                        {status.label}
                      </Badge>
                    </Group>
                    <Text size="sm">
                      {entry.service?.name ?? 'Dowolny zabieg'}
                      {entry.staff?.name ? ` · ${entry.staff.name}` : ''}
                    </Text>
                    {entry.customer?.phone && <Text size="sm">Tel.: {entry.customer.phone}</Text>}
                    <Text size="xs" c="dimmed">
                      Zapis: {formatDateTime(entry.created_at)}
                    </Text>
                    <WindowInfo entry={entry} />
                  </Stack>
                  {open && (
                    <Group gap="xs">
                      <Button
                        size="xs"
                        variant="light"
                        loading={updateMutation.isPending}
                        onClick={() => updateMutation.mutate({ id: entry.id, status: 'CONTACTED' })}
                      >
                        Skontaktowano się
                      </Button>
                      <Button
                        size="xs"
                        variant="subtle"
                        color="gray"
                        loading={updateMutation.isPending}
                        onClick={() => updateMutation.mutate({ id: entry.id, status: 'CANCELLED' })}
                      >
                        Usuń
                      </Button>
                    </Group>
                  )}
                </Group>
              </Card>
            );
          })}
        </Stack>
      )}
    </Container>
  );
}
