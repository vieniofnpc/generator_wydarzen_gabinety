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
  Textarea,
  Loader,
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
  IconBrandFacebook,
  IconCopy,
  IconCheck,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';

dayjs.locale('pl');

interface BulkSlotFormValues {
  service_id: string;
  staff_id: string;
  date: Date | null;
  start_time: string;
  end_time: string;
}

interface SlotGroup {
  key: string;
  serviceName: string;
  serviceId: string;
  staffId: string | null;
  staffName: string | null;
  date: string;
  dateFormatted: string;
  slots: any[];
  freeCount: number;
  confirmedCount: number;
  lockedCount: number;
}

function SlotStatusBadge({ status, blocked }: { status: string; blocked?: boolean }) {
  if (status === 'FREE' && blocked) {
    return (
      <Tooltip label="Koliduje z rezerwacją tej pracownicy (lub przerwą po zabiegu), więc klientki go nie zobaczą">
        <Badge color="gray" variant="light" size="sm">
          Zasłonięty
        </Badge>
      </Tooltip>
    );
  }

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
    const staffId = slot.staff_id ?? null;
    const staffName = slot.staff?.name ?? null;
    const key = `${serviceId}-${staffId ?? 'none'}-${date}`;

    if (!groups[key]) {
      groups[key] = {
        key,
        serviceName,
        serviceId,
        staffId,
        staffName,
        date,
        dateFormatted: dayjs(slot.start_time).format('dddd, DD.MM.YYYY'),
        slots: [],
        freeCount: 0,
        confirmedCount: 0,
        lockedCount: 0,
      };
    }

    groups[key].slots.push(slot);

    if (slot.status === 'FREE' && !slot.blocked) groups[key].freeCount++;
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
  const [selectedStaff, setSelectedStaff] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Post generation state
  const [postModalOpened, { open: openPostModal, close: closePostModal }] = useDisclosure(false);
  const [selectedGroup, setSelectedGroup] = useState<SlotGroup | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [generatedContent, setGeneratedContent] = useState<string>('');
  const [generatedPostId, setGeneratedPostId] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const form = useForm<BulkSlotFormValues>({
    initialValues: {
      service_id: '',
      staff_id: '',
      date: null,
      start_time: '09:00',
      end_time: '17:00',
    },
    validate: {
      service_id: (value) => (value ? null : 'Wybierz zabieg'),
      staff_id: (value) => (value ? null : 'Wybierz pracownicę'),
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

  // Fetch all active staff (for the filter bar)
  const { data: allStaffData } = useQuery({
    queryKey: ['staff', 'active'],
    queryFn: () => apiClient.getStaff('active'),
  });

  // Fetch staff qualified for the currently-selected service in the bulk-create form
  const { data: qualifiedStaffData } = useQuery({
    queryKey: ['staff', 'active', form.values.service_id],
    queryFn: () => apiClient.getStaff('active', form.values.service_id),
    enabled: !!form.values.service_id,
  });

  // Fetch slots with filters
  const { data: slotsData, isLoading, error } = useQuery({
    queryKey: ['slots', selectedService, selectedStaff, selectedDate?.toISOString()],
    queryFn: () =>
      apiClient.getSlots({
        service_id: selectedService || undefined,
        staff_id: selectedStaff || undefined,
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

  // Fetch post templates
  const { data: templatesData } = useQuery({
    queryKey: ['postTemplates'],
    queryFn: () => apiClient.getPostTemplates(),
  });

  // Generate post mutation
  const generatePostMutation = useMutation({
    mutationFn: (data: { template_id: string; service_id: string; date: string; slot_ids: string[] }) =>
      apiClient.generatePost(data),
    onSuccess: (data) => {
      setGeneratedContent(data.post.content);
      setGeneratedPostId(data.post.id);
      setIsCopied(false); // Reset copied state when new post is generated
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się wygenerować posta',
        color: 'red',
      });
    },
  });

  // Update post status mutation
  const updatePostStatusMutation = useMutation({
    mutationFn: (postId: string) => apiClient.updatePostStatus(postId, 'copied'),
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zaktualizować statusu',
        color: 'red',
      });
    },
  });

  const createBulkMutation = useMutation({
    mutationFn: (values: BulkSlotFormValues) =>
      apiClient.createSlotsBulk({
        service_id: values.service_id,
        staff_id: values.staff_id,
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

  const allStaffOptions = allStaffData?.staff.map((s: any) => ({
    value: s.id,
    label: s.name,
  })) || [];

  const qualifiedStaffOptions = qualifiedStaffData?.staff.map((s: any) => ({
    value: s.id,
    label: s.name,
  })) || [];

  // Template options for select
  const templateOptions = templatesData?.templates.map((t: any) => ({
    value: t.id,
    label: t.name,
  })) || [];

  const handleSubmit = (values: BulkSlotFormValues) => {
    createBulkMutation.mutate(values);
  };

  // Open post modal and optionally generate if template is already selected
  const handleOpenPostModal = (group: SlotGroup) => {
    setSelectedGroup(group);
    setGeneratedContent('');
    openPostModal();

    // If a template is already selected (from previous use), auto-generate
    if (selectedTemplateId) {
      const freeSlotIds = group.slots.filter((s) => s.status === 'FREE').map((s) => s.id);
      if (freeSlotIds.length > 0) {
        generatePostMutation.mutate({
          template_id: selectedTemplateId,
          service_id: group.serviceId,
          date: group.date,
          slot_ids: freeSlotIds,
        });
      }
    }
  };

  // Handle template selection change
  const handleTemplateChange = (templateId: string | null) => {
    setSelectedTemplateId(templateId);
    if (templateId && selectedGroup) {
      const freeSlotIds = selectedGroup.slots.filter((s) => s.status === 'FREE').map((s) => s.id);
      if (freeSlotIds.length > 0) {
        generatePostMutation.mutate({
          template_id: templateId,
          service_id: selectedGroup.serviceId,
          date: selectedGroup.date,
          slot_ids: freeSlotIds,
        });
      }
    } else {
      setGeneratedContent('');
    }
  };

  // Close post modal and reset state
  const handleClosePostModal = () => {
    closePostModal();
    setSelectedGroup(null);
    setGeneratedContent('');
    setGeneratedPostId(null);
    setIsCopied(false);
  };

  // Handle copy and update status
  const handleCopyPost = async () => {
    if (!generatedContent) return;

    try {
      // Copy to clipboard
      await navigator.clipboard.writeText(generatedContent);
      setIsCopied(true);

      // Update status in database
      if (generatedPostId) {
        updatePostStatusMutation.mutate(generatedPostId);
      }

      notifications.show({
        title: 'Skopiowano!',
        message: 'Treść posta została skopiowana do schowka',
        color: 'teal',
      });
    } catch (err) {
      notifications.show({
        title: 'Błąd',
        message: 'Nie udało się skopiować do schowka',
        color: 'red',
      });
    }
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
            <Select
              placeholder="Wszyscy pracownicy"
              data={[{ value: '', label: 'Wszyscy pracownicy' }, ...allStaffOptions]}
              value={selectedStaff}
              onChange={setSelectedStaff}
              clearable
              style={{ width: 220 }}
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
                        <Text fw={600}>
                          {group.serviceName} — {group.staffName || 'Bez przypisania'}
                        </Text>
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
                      {group.freeCount > 0 && (
                        <Tooltip label="Generuj post na Facebooka">
                          <ActionIcon
                            variant="light"
                            color="blue"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenPostModal(group);
                            }}
                          >
                            <IconBrandFacebook size={14} />
                          </ActionIcon>
                        </Tooltip>
                      )}
                    </Group>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  <Table striped highlightOnHover withTableBorder={false}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Godzina</Table.Th>
                        <Table.Th>Pracownica</Table.Th>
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
                            <Text size="sm">{slot.staff?.name ?? '—'}</Text>
                          </Table.Td>
                          <Table.Td>
                            <SlotStatusBadge status={slot.status} blocked={slot.blocked} />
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
              onChange={(value) => {
                form.setFieldValue('service_id', value || '');
                form.setFieldValue('staff_id', '');
              }}
            />

            <Select
              label="Pracownica"
              placeholder={form.values.service_id ? 'Wybierz pracownicę' : 'Najpierw wybierz zabieg'}
              data={qualifiedStaffOptions}
              disabled={!form.values.service_id}
              required
              {...form.getInputProps('staff_id')}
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

      {/* Post Generation Modal */}
      <Modal
        opened={postModalOpened}
        onClose={handleClosePostModal}
        title={
          <Group gap="xs">
            <IconBrandFacebook size={20} />
            <span>Generuj post na Facebooka</span>
          </Group>
        }
        size="lg"
      >
        <Stack>
          {selectedGroup && (
            <Paper withBorder p="sm" radius="md" bg="gray.0">
              <Group gap="xs">
                <Text size="sm" fw={500}>{selectedGroup.serviceName}</Text>
                <Text size="sm" c="dimmed">•</Text>
                <Text size="sm" c="dimmed">{selectedGroup.dateFormatted}</Text>
                <Text size="sm" c="dimmed">•</Text>
                <Badge color="green" variant="light" size="sm">
                  {selectedGroup.freeCount} wolnych terminów
                </Badge>
              </Group>
            </Paper>
          )}

          <Select
            label="Styl posta"
            placeholder="Wybierz styl"
            data={templateOptions}
            value={selectedTemplateId}
            onChange={handleTemplateChange}
            description="Wybierz jeden z dostępnych stylów posta"
          />

          <div style={{ position: 'relative' }}>
            <Textarea
              label="Wygenerowany post"
              placeholder="Wybierz styl, aby wygenerować treść posta..."
              value={generatedContent}
              readOnly
              minRows={10}
              maxRows={15}
              autosize
              styles={{
                input: {
                  fontFamily: 'monospace',
                  fontSize: '14px',
                },
              }}
            />
            {generatePostMutation.isPending && (
              <div
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <Loader size="sm" />
              </div>
            )}
          </div>

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={handleClosePostModal}>
              Zamknij
            </Button>
            <Button
              color={isCopied ? 'teal' : 'blue'}
              leftSection={isCopied ? <IconCheck size={16} /> : <IconCopy size={16} />}
              onClick={handleCopyPost}
              disabled={!generatedContent}
              loading={updatePostStatusMutation.isPending}
            >
              {isCopied ? 'Skopiowano!' : 'Kopiuj do schowka'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  );
}
