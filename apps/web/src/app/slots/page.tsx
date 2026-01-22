'use client';

// =============================================================================
// Slots (Terminy) Page with Bulk Creation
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
  ActionIcon,
  Modal,
  Select,
  Skeleton,
  Alert,
  Table,
  Menu,
  Paper,
} from '@mantine/core';
import { DatePickerInput, TimeInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconPlus,
  IconTrash,
  IconAlertCircle,
  IconClock,
  IconCalendar,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';

dayjs.locale('pl');

interface BulkSlotFormValues {
  service_id: string;
  date: Date | null;
  start_time: string;
  end_time: string;
}

function SlotStatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    FREE: 'green',
    LOCKED: 'yellow',
    CONFIRMED: 'blue',
  };
  const labels: Record<string, string> = {
    FREE: 'Wolny',
    LOCKED: 'Zablokowany',
    CONFIRMED: 'Zarezerwowany',
  };

  return (
    <Badge color={colors[status] || 'gray'} variant="light">
      {labels[status] || status}
    </Badge>
  );
}

export default function SlotsPage() {
  const queryClient = useQueryClient();
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const form = useForm<BulkSlotFormValues>({
    initialValues: {
      service_id: '',
      date: null,
      start_time: '09:00',
      end_time: '17:00',
    },
    validate: {
      service_id: (value) => (value ? null : 'Wybierz zabieg'),
      date: (value) => (value ? null : 'Wybierz datę'),
      start_time: (value) => (value ? null : 'Wprowadź godzinę rozpoczęcia'),
      end_time: (value) => (value ? null : 'Wprowadź godzinę zakończenia'),
    },
  });

  // Fetch services for select
  const { data: servicesData } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices(true),
  });

  // Fetch slots with filters
  const { data: slotsData, isLoading, error } = useQuery({
    queryKey: ['slots', selectedService, selectedDate?.toISOString()],
    queryFn: () =>
      apiClient.getSlots({
        service_id: selectedService || undefined,
        date_from: selectedDate
          ? dayjs(selectedDate).startOf('day').toISOString()
          : undefined,
        date_to: selectedDate
          ? dayjs(selectedDate).endOf('day').toISOString()
          : undefined,
      }),
  });

  const createBulkMutation = useMutation({
    mutationFn: (values: BulkSlotFormValues) =>
      apiClient.createSlotsBulk({
        service_id: values.service_id,
        date: dayjs(values.date).format('YYYY-MM-DD'),
        start_time: values.start_time,
        end_time: values.end_time,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      notifications.show({
        title: 'Sukces',
        message: `Utworzono ${data.created} terminów`,
        color: 'green',
      });
      closeModal();
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się utworzyć terminów',
        color: 'red',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteSlot,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      notifications.show({
        title: 'Sukces',
        message: 'Termin został usunięty',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się usunąć terminu',
        color: 'red',
      });
    },
  });

  const serviceOptions = servicesData?.services.map((s) => ({
    value: s.id,
    label: `${s.name} (${s.duration_min} min)`,
  })) || [];

  const handleSubmit = (values: BulkSlotFormValues) => {
    createBulkMutation.mutate(values);
  };

  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować terminów
        </Alert>
      </Container>
    );
  }

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Group justify="space-between">
          <div>
            <Title order={1}>Terminy 📅</Title>
            <Text c="dimmed" mt="xs">
              Twórz i zarządzaj dostępnymi terminami
            </Text>
          </div>
          <Button leftSection={<IconPlus size={16} />} onClick={openModal}>
            Dodaj terminy
          </Button>
        </Group>

        {/* Filters */}
        <Paper withBorder p="md" radius="md">
          <Group>
            <Select
              placeholder="Wszystkie zabiegi"
              data={[{ value: '', label: 'Wszystkie zabiegi' }, ...serviceOptions]}
              value={selectedService}
              onChange={setSelectedService}
              clearable
              style={{ width: 250 }}
            />
            <DatePickerInput
              placeholder="Wybierz datę"
              value={selectedDate}
              onChange={setSelectedDate}
              clearable
              leftSection={<IconCalendar size={16} />}
              locale="pl"
              style={{ width: 200 }}
            />
          </Group>
        </Paper>

        {/* Slots Table */}
        {isLoading ? (
          <Stack gap="md">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} height={50} radius="md" />
            ))}
          </Stack>
        ) : slotsData?.slots.length === 0 ? (
          <Card withBorder radius="md" padding="xl">
            <Text ta="center" c="dimmed">
              Brak terminów do wyświetlenia. Dodaj nowe terminy! 🗓️
            </Text>
          </Card>
        ) : (
          <Paper withBorder radius="md">
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Data i godzina</Table.Th>
                  <Table.Th>Zabieg</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th style={{ width: 80 }}>Akcje</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {slotsData?.slots.map((slot) => (
                  <Table.Tr key={slot.id}>
                    <Table.Td>
                      <Group gap="xs">
                        <IconClock size={14} />
                        {dayjs(slot.start_time).format('DD.MM.YYYY HH:mm')}
                      </Group>
                    </Table.Td>
                    <Table.Td>{slot.service?.name || '-'}</Table.Td>
                    <Table.Td>
                      <SlotStatusBadge status={slot.status} />
                    </Table.Td>
                    <Table.Td>
                      {slot.status === 'FREE' && (
                        <ActionIcon
                          color="red"
                          variant="subtle"
                          onClick={() => deleteMutation.mutate(slot.id)}
                          loading={deleteMutation.isPending}
                        >
                          <IconTrash size={16} />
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

      {/* Bulk Create Modal */}
      <Modal
        opened={modalOpened}
        onClose={closeModal}
        title="Dodaj terminy (bulk)"
        size="md"
      >
        <form onSubmit={form.onSubmit(handleSubmit)}>
          <Stack>
            <Select
              label="Zabieg"
              placeholder="Wybierz zabieg"
              data={serviceOptions}
              required
              {...form.getInputProps('service_id')}
            />

            <DatePickerInput
              label="Data"
              placeholder="Wybierz datę"
              required
              minDate={new Date()}
              locale="pl"
              {...form.getInputProps('date')}
            />

            <Group grow>
              <TimeInput
                label="Od godziny"
                required
                {...form.getInputProps('start_time')}
              />
              <TimeInput
                label="Do godziny"
                required
                {...form.getInputProps('end_time')}
              />
            </Group>

            <Text size="sm" c="dimmed">
              Terminy zostaną utworzone automatycznie co {
                serviceOptions.find((s) => s.value === form.values.service_id)?.label?.match(/\((\d+) min\)/)?.[1] || '?'
              } minut
            </Text>

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeModal}>
                Anuluj
              </Button>
              <Button type="submit" loading={createBulkMutation.isPending}>
                Utwórz terminy
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Container>
  );
}
