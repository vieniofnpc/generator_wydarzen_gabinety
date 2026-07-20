'use client';

// =============================================================================
// Bookings (Wizyty) Page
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
  Modal,
  Textarea,
  Checkbox,
  Skeleton,
  Alert,
  Table,
  Paper,
  SegmentedControl,
  ActionIcon,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconX,
  IconAlertCircle,
  IconUser,
  IconClock,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';

dayjs.locale('pl');

function BookingStatusBadge({ status }: { status: string }) {
  return (
    <Badge
      color={status === 'CONFIRMED' ? 'green' : 'red'}
      variant="light"
    >
      {status === 'CONFIRMED' ? 'Potwierdzona' : 'Odwołana'}
    </Badge>
  );
}

export default function BookingsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('CONFIRMED');
  const [cancelModalOpened, { open: openCancelModal, close: closeCancelModal }] = useDisclosure(false);
  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [notifyCustomer, setNotifyCustomer] = useState(true);

  const { data, isLoading, error } = useQuery({
    queryKey: ['bookings', statusFilter],
    queryFn: () => apiClient.getBookings({ status: statusFilter as any }),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, notify, reason }: { id: string; notify: boolean; reason?: string }) =>
      apiClient.cancelBooking(id, notify, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      notifications.show({
        title: 'Sukces',
        message: 'Wizyta została odwołana',
        color: 'green',
      });
      closeCancelModal();
      setSelectedBooking(null);
      setCancelReason('');
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się odwołać wizyty',
        color: 'red',
      });
    },
  });

  const handleCancelClick = (booking: any) => {
    setSelectedBooking(booking);
    openCancelModal();
  };

  const handleConfirmCancel = () => {
    if (selectedBooking) {
      cancelMutation.mutate({
        id: selectedBooking.id,
        notify: notifyCustomer,
        reason: cancelReason || undefined,
      });
    }
  };

  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować wizyt
        </Alert>
      </Container>
    );
  }

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <div>
          <Title order={1}>Wizyty 📋</Title>
          <Text c="dimmed" mt="xs">
            Zarządzaj rezerwacjami klientek
          </Text>
        </div>

        {/* Filter */}
        <Paper withBorder p="md" radius="md">
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            data={[
              { label: 'Potwierdzone', value: 'CONFIRMED' },
              { label: 'Odwołane', value: 'CANCELLED' },
            ]}
          />
        </Paper>

        {/* Bookings Table */}
        {isLoading ? (
          <Stack gap="md">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} height={60} radius="md" />
            ))}
          </Stack>
        ) : data?.bookings.length === 0 ? (
          <Card withBorder radius="md" padding="xl">
            <Text ta="center" c="dimmed">
              Brak wizyt do wyświetlenia
            </Text>
          </Card>
        ) : (
          <Paper withBorder radius="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Data i godzina</Table.Th>
                  <Table.Th>Klientka</Table.Th>
                  <Table.Th>Zabieg</Table.Th>
                  <Table.Th>Pracownica</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th style={{ width: 80 }}>Akcje</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data?.bookings.map((booking) => (
                  <Table.Tr key={booking.id}>
                    <Table.Td>
                      <Group gap="xs">
                        <IconClock size={14} />
                        {dayjs(booking.slot.start_time).format('DD.MM.YYYY HH:mm')}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group gap="xs">
                        <IconUser size={14} />
                        {booking.customer.first_name}
                      </Group>
                    </Table.Td>
                    <Table.Td>{booking.slot.service?.name || '-'}</Table.Td>
                    <Table.Td>{booking.slot.staff?.name || '—'}</Table.Td>
                    <Table.Td>
                      <BookingStatusBadge status={booking.status} />
                    </Table.Td>
                    <Table.Td>
                      {booking.status === 'CONFIRMED' && (
                        <ActionIcon
                          color="red"
                          variant="subtle"
                          onClick={() => handleCancelClick(booking)}
                          title="Odwołaj wizytę"
                        >
                          <IconX size={16} />
                        </ActionIcon>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Paper>
        )}
      </Stack>

      {/* Cancel Modal */}
      <Modal
        opened={cancelModalOpened}
        onClose={closeCancelModal}
        title="Odwołaj wizytę"
        size="md"
      >
        <Stack>
          {selectedBooking && (
            <Alert color="yellow" variant="light">
              <Text size="sm">
                <strong>{selectedBooking.customer.first_name}</strong> -{' '}
                {selectedBooking.slot.service?.name}
                <br />
                {dayjs(selectedBooking.slot.start_time).format('DD.MM.YYYY HH:mm')}
              </Text>
            </Alert>
          )}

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

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeCancelModal}>
              Anuluj
            </Button>
            <Button
              color="red"
              onClick={handleConfirmCancel}
              loading={cancelMutation.isPending}
            >
              Odwołaj wizytę
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  );
}
