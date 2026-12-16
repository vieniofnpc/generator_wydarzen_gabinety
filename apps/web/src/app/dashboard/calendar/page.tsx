'use client';

// =============================================================================
// Calendar Page - Monthly view of confirmed bookings
// =============================================================================

import { useState, useMemo } from 'react';
import {
  Container,
  Title,
  Text,
  Group,
  Stack,
  Button,
  Paper,
  Skeleton,
  Modal,
  ActionIcon,
  Box,
  Textarea,
  Checkbox,
  Badge,
  Anchor,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { CustomerDrawer } from '@/components/customers/CustomerDrawer';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconChevronLeft,
  IconChevronRight,
  IconX,
  IconClock,
  IconUser,
  IconScissors,
  IconUserOff,
  IconArrowBackUp,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';

dayjs.locale('pl');

// Colour and label per booking status (cancelled bookings are not shown in the calendar)
const STATUS_STYLE: Record<string, { color: string; label: string }> = {
  CONFIRMED: { color: 'green', label: 'Potwierdzona' },
  COMPLETED: { color: 'teal', label: 'Odbyta' },
  NO_SHOW: { color: 'orange', label: 'Nie stawiła się' },
};

const WEEK_DAYS = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'];

// Generate days for calendar grid starting from Monday of the first week
function getCalendarDays(year: number, month: number): dayjs.Dayjs[] {
  const firstDay = dayjs(new Date(year, month, 1));
  const dayOfWeek = firstDay.day(); // 0=Sun, 1=Mon ... 6=Sat
  const offsetFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const start = firstDay.subtract(offsetFromMonday, 'day');

  // Calculate exact rows needed (5 or 6 weeks)
  const numRows = Math.ceil((offsetFromMonday + firstDay.daysInMonth()) / 7);

  return Array.from({ length: numRows * 7 }, (_, i) => start.add(i, 'day'));
}

export default function CalendarPage() {
  const today = dayjs();
  const [currentMonth, setCurrentMonth] = useState(() => today.startOf('month'));
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [profileCustomerId, setProfileCustomerId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const queryClient = useQueryClient();

  const calendarDays = useMemo(
    () => getCalendarDays(currentMonth.year(), currentMonth.month()),
    [currentMonth]
  );

  const dateFrom = calendarDays[0].toISOString();
  const dateTo = calendarDays[calendarDays.length - 1].add(1, 'day').toISOString();

  const { data, isLoading } = useQuery({
    queryKey: ['bookings-calendar', dateFrom, dateTo],
    queryFn: () =>
      apiClient.getBookings({
        status: 'CONFIRMED,COMPLETED,NO_SHOW',
        date_from: dateFrom,
        date_to: dateTo,
      }),
  });

  // Group bookings by YYYY-MM-DD
  const bookingsByDay = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const booking of data?.bookings ?? []) {
      const key = dayjs(booking.slot.start_time).format('YYYY-MM-DD');
      if (!map[key]) map[key] = [];
      map[key].push(booking);
    }
    return map;
  }, [data]);

  const cancelMutation = useMutation({
    mutationFn: ({ id, notify, reason }: { id: string; notify: boolean; reason?: string }) =>
      apiClient.cancelBooking(id, notify, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      notifications.show({ title: 'Sukces', message: 'Wizyta została odwołana', color: 'green' });
      closeModal();
      setSelectedBooking(null);
      setCancelReason('');
    },
    onError: (err) => {
      notifications.show({
        title: 'Błąd',
        message: err instanceof Error ? err.message : 'Nie udało się odwołać wizyty',
        color: 'red',
      });
    },
  });

  const statusChangeMutation = useMutation({
    mutationFn: ({ id, revert }: { id: string; revert: boolean }) =>
      revert ? apiClient.revertBookingNoShow(id) : apiClient.markBookingNoShow(id),
    onSuccess: (_data, { revert }) => {
      queryClient.invalidateQueries({ queryKey: ['bookings-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      notifications.show({
        title: 'Sukces',
        message: revert ? 'Wizyta wróciła do statusu „Odbyta”' : 'Oznaczono: klientka się nie stawiła',
        color: revert ? 'green' : 'orange',
      });
      closeModal();
      setSelectedBooking(null);
    },
    onError: (err) => {
      notifications.show({
        title: 'Błąd',
        message: err instanceof Error ? err.message : 'Nie udało się zmienić statusu wizyty',
        color: 'red',
      });
    },
  });

  const handleBookingClick = (booking: any) => {
    setSelectedBooking(booking);
    openModal();
  };

  const numCols = 7;
  const numRows = calendarDays.length / numCols;

  return (
    <Container size="xl" py="xl">
      <Stack gap="lg">
        {/* Header */}
        <Group justify="space-between" wrap="nowrap">
          <div>
            <Title order={1}>Kalendarz</Title>
            <Text c="dimmed" mt={4}>
              Zarezerwowane wizyty
            </Text>
          </div>
          <Group gap="xs">
            <Button
              variant="default"
              size="xs"
              onClick={() => setCurrentMonth(today.startOf('month'))}
            >
              Dzisiaj
            </Button>
            <ActionIcon
              variant="default"
              onClick={() => setCurrentMonth((m) => m.subtract(1, 'month'))}
            >
              <IconChevronLeft size={16} />
            </ActionIcon>
            <Text fw={600} w={150} ta="center" style={{ textTransform: 'capitalize' }}>
              {currentMonth.format('MMMM YYYY')}
            </Text>
            <ActionIcon
              variant="default"
              onClick={() => setCurrentMonth((m) => m.add(1, 'month'))}
            >
              <IconChevronRight size={16} />
            </ActionIcon>
          </Group>
        </Group>

        {/* Calendar grid */}
        <Paper withBorder radius="md" style={{ overflow: 'hidden' }}>
          {/* Weekday headers */}
          <Box
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              borderBottom: '1px solid var(--mantine-color-default-border)',
              backgroundColor: 'var(--mantine-color-default-hover)',
            }}
          >
            {WEEK_DAYS.map((day) => (
              <Box key={day} py={8} style={{ textAlign: 'center' }}>
                <Text size="xs" fw={600} c="dimmed">
                  {day}
                </Text>
              </Box>
            ))}
          </Box>

          {/* Day cells */}
          <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
            {calendarDays.map((day, idx) => {
              const dateKey = day.format('YYYY-MM-DD');
              const isCurrentMonth = day.month() === currentMonth.month();
              const isToday = day.isSame(today, 'day');
              const dayBookings = bookingsByDay[dateKey] ?? [];
              const isLastRow = Math.floor(idx / numCols) === numRows - 1;
              const isLastCol = (idx + 1) % numCols === 0;

              return (
                <Box
                  key={dateKey}
                  style={{
                    minHeight: 110,
                    padding: '6px 8px',
                    borderRight: isLastCol ? 'none' : '1px solid var(--mantine-color-default-border)',
                    borderBottom: isLastRow ? 'none' : '1px solid var(--mantine-color-default-border)',
                    backgroundColor: isCurrentMonth
                      ? 'var(--mantine-color-body)'
                      : 'var(--mantine-color-default-hover)',
                    opacity: isCurrentMonth ? 1 : 0.6,
                  }}
                >
                  {/* Day number */}
                  <Box
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: isToday ? 'var(--mantine-color-blue-6)' : 'transparent',
                      marginBottom: 4,
                    }}
                  >
                    <Text
                      size="sm"
                      fw={isToday ? 700 : isCurrentMonth ? 500 : 400}
                      c={isToday ? 'white' : isCurrentMonth ? undefined : 'dimmed'}
                    >
                      {day.date()}
                    </Text>
                  </Box>

                  {/* Bookings */}
                  {isLoading && idx < 7 ? (
                    <Skeleton height={18} radius="sm" />
                  ) : (
                    <Stack gap={2}>
                      {dayBookings.slice(0, 3).map((booking) => {
                        const tone = STATUS_STYLE[booking.status]?.color ?? 'green';
                        return (
                        <Box
                          key={booking.id}
                          onClick={() => handleBookingClick(booking)}
                          style={{
                            backgroundColor: `var(--mantine-color-${tone}-light)`,
                            borderLeft: `3px solid var(--mantine-color-${tone}-6)`,
                            borderRadius: '0 4px 4px 0',
                            padding: '2px 5px',
                            cursor: 'pointer',
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          <Text
                            component="span"
                            fw={600}
                            c={`${tone}.7`}
                            style={{ fontSize: 11 }}
                          >
                            {dayjs(booking.slot.start_time).format('HH:mm')}
                          </Text>{' '}
                          {booking.slot.staff?.name && (
                            <Text
                              component="span"
                              c={`${tone}.7`}
                              style={{ fontSize: 11 }}
                            >
                              {booking.slot.staff.name.split(' ')[0]} —{' '}
                            </Text>
                          )}
                          <Text
                            component="span"
                            c={`${tone}.8`}
                            style={{ fontSize: 11 }}
                          >
                            {booking.customer.first_name}
                          </Text>
                        </Box>
                        );
                      })}
                      {dayBookings.length > 3 && (
                        <Text
                          size="xs"
                          c="dimmed"
                          style={{ fontSize: 11, paddingLeft: 5 }}
                        >
                          +{dayBookings.length - 3} więcej
                        </Text>
                      )}
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Box>
        </Paper>

        {/* Legend */}
        <Group gap="md">
          <Group gap={6}>
            <Box
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: 'var(--mantine-color-green-6)',
              }}
            />
            <Text size="xs" c="dimmed">
              Potwierdzona wizyta
            </Text>
          </Group>
          <Group gap={6}>
            <Box
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: 'var(--mantine-color-teal-6)',
              }}
            />
            <Text size="xs" c="dimmed">
              Odbyta
            </Text>
          </Group>
          <Group gap={6}>
            <Box
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: 'var(--mantine-color-orange-6)',
              }}
            />
            <Text size="xs" c="dimmed">
              Nie stawiła się
            </Text>
          </Group>
          <Group gap={6}>
            <Box
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                backgroundColor: 'var(--mantine-color-blue-6)',
              }}
            />
            <Text size="xs" c="dimmed">
              Dzisiaj
            </Text>
          </Group>
        </Group>
      </Stack>

      {/* Booking detail modal */}
      <Modal
        opened={modalOpened}
        onClose={() => {
          closeModal();
          setSelectedBooking(null);
          setCancelReason('');
        }}
        title="Szczegoly wizyty"
        size="sm"
      >
        {selectedBooking && (
          <Stack>
            <Paper withBorder p="md" radius="md">
              <Stack gap="sm">
                <Group gap="xs">
                  <IconClock size={16} />
                  <Text size="sm" fw={500} style={{ textTransform: 'capitalize' }}>
                    {dayjs(selectedBooking.slot.start_time).format('dddd, DD.MM.YYYY')}
                  </Text>
                </Group>
                <Group gap="xs">
                  <IconClock size={16} />
                  <Text size="sm">
                    {dayjs(selectedBooking.slot.start_time).format('HH:mm')}
                    {' – '}
                    {dayjs(selectedBooking.slot.end_time).format('HH:mm')}
                  </Text>
                </Group>
                <Group gap="xs">
                  <IconUser size={16} />
                  <Anchor
                    component="button"
                    type="button"
                    size="sm"
                    onClick={() => setProfileCustomerId(selectedBooking.customer_id)}
                  >
                    {selectedBooking.customer.first_name}
                  </Anchor>
                </Group>
                <Group gap="xs">
                  <IconScissors size={16} />
                  <Text size="sm">{selectedBooking.slot.service?.name ?? '—'}</Text>
                </Group>
                <Group gap="xs">
                  <IconUser size={16} />
                  <Text size="sm">{selectedBooking.slot.staff?.name ?? 'Bez przypisania'}</Text>
                </Group>
                <Group gap="xs">
                  <Badge
                    color={STATUS_STYLE[selectedBooking.status]?.color ?? 'green'}
                    variant="light"
                    w="fit-content"
                  >
                    {STATUS_STYLE[selectedBooking.status]?.label ?? selectedBooking.status}
                  </Badge>
                  {selectedBooking.customer_no_shows > 0 && (
                    <Badge color="orange" variant="outline" size="sm">
                      nieobecności klientki: {selectedBooking.customer_no_shows}
                    </Badge>
                  )}
                </Group>
              </Stack>
            </Paper>

            {/* Cancelling only makes sense for a booking that has not been held yet */}
            {selectedBooking.status === 'CONFIRMED' && (
              <>
                <Textarea
                  label="Powód odwołania (opcjonalnie)"
                  placeholder="Np. Choroba, zmiana grafiku..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  minRows={2}
                />

                <Checkbox
                  label="Powiadom klientkę przez Messenger"
                  checked={notifyCustomer}
                  onChange={(e) => setNotifyCustomer(e.target.checked)}
                />
              </>
            )}

            <Group justify="flex-end" mt="xs">
              <Button variant="subtle" onClick={closeModal}>
                Zamknij
              </Button>
              {selectedBooking.status === 'NO_SHOW' && (
                <Button
                  color="green"
                  variant="light"
                  leftSection={<IconArrowBackUp size={16} />}
                  loading={statusChangeMutation.isPending}
                  onClick={() => statusChangeMutation.mutate({ id: selectedBooking.id, revert: true })}
                >
                  Jednak się odbyła
                </Button>
              )}
              {(selectedBooking.status === 'CONFIRMED' || selectedBooking.status === 'COMPLETED') &&
                dayjs(selectedBooking.slot.start_time).isBefore(dayjs()) && (
                  <Button
                    color="orange"
                    variant="light"
                    leftSection={<IconUserOff size={16} />}
                    loading={statusChangeMutation.isPending}
                    onClick={() => statusChangeMutation.mutate({ id: selectedBooking.id, revert: false })}
                  >
                    Nie stawiła się
                  </Button>
                )}
              {selectedBooking.status === 'CONFIRMED' && (
                <Button
                  color="red"
                  leftSection={<IconX size={16} />}
                  loading={cancelMutation.isPending}
                  onClick={() =>
                    cancelMutation.mutate({
                      id: selectedBooking.id,
                      notify: notifyCustomer,
                      reason: cancelReason || undefined,
                    })
                  }
                >
                  Odwołaj wizytę
                </Button>
              )}
            </Group>
          </Stack>
        )}
      </Modal>

      <CustomerDrawer customerId={profileCustomerId} onClose={() => setProfileCustomerId(null)} />
    </Container>
  );
}
