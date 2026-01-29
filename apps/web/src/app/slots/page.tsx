'use client';

// =============================================================================
// Slots (Terminy) Page with Grouped View
// =============================================================================

import { useState, useMemo } from 'react';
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
  Paper,
  Accordion,
  Table,
  Tooltip,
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
  IconChevronDown,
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

interface SlotGroup {
  key: string;
  serviceName: string;
  serviceId: string;
  date: string;
  dateFormatted: string;
  slots: any[];
  freeCount: number;
  confirmedCount: number;
  lockedCount: number;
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
    <Badge color={colors[status] || 'gray'} variant="light" size="sm">
      {labels[status] || status}
    </Badge>
  );
}

function groupSlots(slots: any[]): SlotGroup[] {
  const groups: Record<string, SlotGroup> = {};

  slots.forEach((slot) => {
    const date = dayjs(slot.start_time).format('YYYY-MM-DD');
    const serviceName = slot.service?.name || 'Nieznany zabieg';
    const serviceId = slot.service_id;
    const key = `${serviceId}-${date}`;

    if (!groups[key]) {
      groups[key] = {
        key,
        serviceName,
        serviceId,
        date,
        dateFormatted: dayjs(slot.start_time).format('dddd, DD.MM.YYYY'),
        slots: [],
        freeCount: 0,
        confirmedCount: 0,
        lockedCount: 0,
      };
    }

    groups[key].slots.push(slot);

    if (slot.status === 'FREE') groups[key].freeCount++;
    else if (slot.status === 'CONFIRMED') groups[key].confirmedCount++;
    else if (slot.status === 'LOCKED') groups[key].lockedCount++;
  });

  // Sort slots within each group by time
  Object.values(groups).forEach((group) => {
    group.slots.sort((a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    );
  });

  // Sort groups by date, then by service name
  return Object.values(groups).sort((a, b) => {
    const dateCompare = a.date.localeCompare(b.date);
    if (dateCompare !== 0) return dateCompare;
    return a.serviceName.localeCompare(b.serviceName);
  });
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
    queryFn: () => apiClient.getServices('active'),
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

  // Group slots by service and date
  const groupedSlots = useMemo(() => {
    if (!slotsData?.slots) return [];
    return groupSlots(slotsData.slots);
  }, [slotsData?.slots]);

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

  const serviceOptions = servicesData?.services.map((s: any) => ({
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

        {/* Grouped Slots */}
        {isLoading ? (
          <Stack gap="md">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} height={80} radius="md" />
            ))}
          </Stack>
        ) : groupedSlots.length === 0 ? (
          <Card withBorder radius="md" padding="xl">
            <Text ta="center" c="dimmed">
              Brak terminów do wyświetlenia. Dodaj nowe terminy! 🗓️
            </Text>
          </Card>
        ) : (
          <Accordion variant="separated" radius="md">
            {groupedSlots.map((group) => (
              <Accordion.Item key={group.key} value={group.key}>
                <Accordion.Control>
                  <Group justify="space-between" wrap="nowrap" pr="md">
                    <Group gap="md">
                      <div>
                        <Text fw={600}>{group.serviceName}</Text>
                        <Text size="sm" c="dimmed">
                          {group.dateFormatted}
                        </Text>
                      </div>
                    </Group>
                    <Group gap="xs">
                      <Tooltip label="Wolne terminy">
                        <Badge color="green" variant="light" size="sm">
                          {group.freeCount} wolnych
                        </Badge>
                      </Tooltip>
                      {group.confirmedCount > 0 && (
                        <Tooltip label="Zarezerwowane">
                          <Badge color="blue" variant="light" size="sm">
                            {group.confirmedCount} zarezerwowanych
                          </Badge>
                        </Tooltip>
                      )}
                      {group.lockedCount > 0 && (
                        <Tooltip label="Zablokowane (w trakcie rezerwacji)">
                          <Badge color="yellow" variant="light" size="sm">
                            {group.lockedCount} zablokowanych
                          </Badge>
                        </Tooltip>
                      )}
                      <Badge variant="default" size="sm">
                        {group.slots.length} terminów
                      </Badge>
                    </Group>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  <Table striped highlightOnHover withTableBorder={false}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Godzina</Table.Th>
                        <Table.Th>Status</Table.Th>
                        <Table.Th style={{ width: 80 }}>Akcje</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {group.slots.map((slot) => (
                        <Table.Tr key={slot.id}>
                          <Table.Td>
                            <Group gap="xs">
                              <IconClock size={14} />
                              <Text size="sm">
                                {dayjs(slot.start_time).format('HH:mm')} - {dayjs(slot.end_time).format('HH:mm')}
                              </Text>
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <SlotStatusBadge status={slot.status} />
                          </Table.Td>
                          <Table.Td>
                            {slot.status === 'FREE' && (
                              <Tooltip label="Usuń termin">
                                <ActionIcon
                                  color="red"
                                  variant="subtle"
                                  size="sm"
                                  onClick={() => deleteMutation.mutate(slot.id)}
                                  loading={deleteMutation.isPending}
                                >
                                  <IconTrash size={14} />
                                </ActionIcon>
                              </Tooltip>
                            )}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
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
                serviceOptions.find((s: any) => s.value === form.values.service_id)?.label?.match(/\((\d+) min\)/)?.[1] || '?'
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
