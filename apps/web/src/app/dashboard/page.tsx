'use client';

// =============================================================================
// Dashboard Page - Today's view
// =============================================================================

import {
  Container,
  Title,
  Grid,
  Card,
  Text,
  Group,
  Stack,
  Badge,
  Skeleton,
  Alert,
  SimpleGrid,
  ThemeIcon,
  Paper,
} from '@mantine/core';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  IconCalendar,
  IconCheck,
  IconX,
  IconClock,
  IconAlertCircle,
  IconUserOff,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import { useAppStore } from '@/lib/store';

const BOOKING_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  CONFIRMED: { label: 'Potwierdzona', color: 'green' },
  COMPLETED: { label: 'Odbyta', color: 'teal' },
  NO_SHOW: { label: 'Nie stawiła się', color: 'orange' },
  CANCELLED: { label: 'Odwołana', color: 'red' },
};

function StatCard({
  title,
  value,
  icon: Icon,
  color,
}: {
  title: string;
  value: number;
  icon: typeof IconCalendar;
  color: string;
}) {
  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="space-between">
        <div>
          <Text c="dimmed" size="xs" tt="uppercase" fw={700}>
            {title}
          </Text>
          <Text fw={700} size="xl">
            {value}
          </Text>
        </div>
        <ThemeIcon color={color} variant="light" size={38} radius="md">
          <Icon size={24} />
        </ThemeIcon>
      </Group>
    </Paper>
  );
}

function BookingCard({
  booking,
}: {
  booking: {
    id: string;
    time: string;
    service_name: string;
    staff_name?: string | null;
    customer_name: string;
    status: string;
  };
}) {
  return (
    <Card withBorder radius="md" padding="md">
      <Group justify="space-between" mb="xs">
        <Group gap="xs">
          <IconClock size={16} />
          <Text fw={500}>{booking.time}</Text>
        </Group>
        <Badge
          color={(BOOKING_STATUS_LABELS[booking.status] ?? { color: 'gray' }).color}
          variant="light"
        >
          {(BOOKING_STATUS_LABELS[booking.status] ?? { label: booking.status }).label}
        </Badge>
      </Group>
      <Text size="sm" c="dimmed">
        {booking.service_name}
        {booking.staff_name ? ` • ${booking.staff_name}` : ''}
      </Text>
      <Text size="sm" fw={500} mt="xs">
        👤 {booking.customer_name}
      </Text>
    </Card>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { tenant } = useAppStore();

  // Nowy salon (wizard nieukonczony i niepominiety, brak zabiegow) trafia do wizarda
  const { data: tenantData } = useQuery({ queryKey: ['tenant'], queryFn: apiClient.getTenant });
  const { data: servicesData } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices('active'),
  });
  const needsOnboarding =
    !!tenantData && !!servicesData && !tenantData.tenant.settings?.onboarding && servicesData.services.length === 0;
  useEffect(() => {
    if (needsOnboarding) router.replace('/onboarding');
  }, [needsOnboarding, router]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: apiClient.getDashboard,
    refetchInterval: 60000, // Refresh every minute
  });

  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować danych dashboardu
        </Alert>
      </Container>
    );
  }

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        {/* Header */}
        <div>
          <Title order={1}>Witaj w {tenant?.name}! 👋</Title>
          <Text c="dimmed" mt="xs">
            Oto podsumowanie Twojego dnia
          </Text>
        </div>

        {/* Facebook warning */}
        {!tenant?.fb_connected && (
          <Alert
            icon={<IconAlertCircle size={16} />}
            color="yellow"
            title="Połącz Facebook"
          >
            Połącz swoją stronę Facebook, aby klientki mogły rezerwować wizyty przez Messenger.
          </Alert>
        )}

        {/* Stats */}
        {isLoading ? (
          <SimpleGrid cols={{ base: 2, md: 5 }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} height={80} radius="md" />
            ))}
          </SimpleGrid>
        ) : (
          <SimpleGrid cols={{ base: 2, md: 5 }}>
            <StatCard
              title="Wizyty dziś"
              value={data?.stats.today.bookings ?? 0}
              icon={IconCalendar}
              color="blue"
            />
            <StatCard
              title="Ten tydzień"
              value={data?.stats.week.bookings ?? 0}
              icon={IconCalendar}
              color="cyan"
            />
            <StatCard
              title="Zrealizowane"
              value={data?.stats.month.completed ?? 0}
              icon={IconCheck}
              color="green"
            />
            <StatCard
              title="Nie stawiła się"
              value={data?.stats.month.no_show ?? 0}
              icon={IconUserOff}
              color="orange"
            />
            <StatCard
              title="Odwołane"
              value={data?.stats.month.cancelled ?? 0}
              icon={IconX}
              color="red"
            />
          </SimpleGrid>
        )}

        {/* Today's bookings */}
        <div>
          <Title order={2} size="h3" mb="md">
            Wizyty na dziś 📅
          </Title>

          {isLoading ? (
            <Stack gap="md">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} height={100} radius="md" />
              ))}
            </Stack>
          ) : data?.today_bookings.length === 0 ? (
            <Card withBorder radius="md" padding="xl">
              <Text ta="center" c="dimmed">
                Brak wizyt na dziś 🎉
              </Text>
            </Card>
          ) : (
            <Grid>
              {data?.today_bookings.map((booking) => (
                <Grid.Col span={{ base: 12, sm: 6, md: 4 }} key={booking.id}>
                  <BookingCard booking={booking} />
                </Grid.Col>
              ))}
            </Grid>
          )}
        </div>
      </Stack>
    </Container>
  );
}
