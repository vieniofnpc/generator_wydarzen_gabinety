'use client';

// =============================================================================
// Customers (Klientki) Page: list with search; the profile opens in a side panel
// =============================================================================

import { useState } from 'react';
import { Container, Title, Text, Group, Stack, Badge, Card, TextInput, Alert, Skeleton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { IconAlertCircle, IconSearch } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { apiClient } from '@/lib/api';
import { CustomerDrawer } from '@/components/customers/CustomerDrawer';

export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['customers', 'list', debounced],
    queryFn: () => apiClient.getCustomers(debounced.trim() || undefined),
  });

  const customers: any[] = data?.customers ?? [];

  return (
    <Container size="md" py="md">
      <Title order={2} mb="xs">
        Klientki
      </Title>
      <Text c="dimmed" size="sm" mb="md">
        Notatki i tagi widzi tylko salon. Klientki nie mają do nich dostępu.
      </Text>

      <TextInput
        placeholder="Szukaj po imieniu lub telefonie"
        leftSection={<IconSearch size={16} />}
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
        mb="md"
      />

      {error && (
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować klientek
        </Alert>
      )}

      {isLoading && (
        <Stack>
          <Skeleton height={64} />
          <Skeleton height={64} />
          <Skeleton height={64} />
        </Stack>
      )}

      {!isLoading && !error && customers.length === 0 && (
        <Text c="dimmed" ta="center" py="xl">
          {debounced.trim() ? 'Nikogo nie znaleziono' : 'Klientki pojawią się tu po pierwszej rozmowie z botem'}
        </Text>
      )}

      <Stack gap="xs">
        {customers.map((c) => (
          <Card
            key={c.id}
            withBorder
            padding="sm"
            style={{ cursor: 'pointer' }}
            onClick={() => setSelectedId(c.id)}
          >
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <div style={{ minWidth: 0 }}>
                <Text fw={600}>{c.first_name}</Text>
                <Text size="xs" c="dimmed">
                  {c.phone ? `${c.phone} · ` : ''}
                  {c.last_visit_at
                    ? `ostatnia wizyta ${dayjs(c.last_visit_at).format('DD.MM.YYYY')}`
                    : 'bez wizyt'}
                </Text>
                {c.tags.length > 0 && (
                  <Group gap={4} mt={6}>
                    {c.tags.map((t: string) => (
                      <Badge key={t} variant="light" size="sm">
                        {t}
                      </Badge>
                    ))}
                  </Group>
                )}
              </div>
              <Group gap="xs" wrap="nowrap">
                <Badge color="green" variant="light" title="Odbyte wizyty">
                  {c.stats.completed}
                </Badge>
                {c.stats.no_shows > 0 && (
                  <Badge color="orange" variant="light" title="Nieobecności">
                    nieobecności: {c.stats.no_shows}
                  </Badge>
                )}
              </Group>
            </Group>
          </Card>
        ))}
      </Stack>

      <CustomerDrawer customerId={selectedId} onClose={() => setSelectedId(null)} />
    </Container>
  );
}
