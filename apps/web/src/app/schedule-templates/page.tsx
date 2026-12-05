'use client';

// =============================================================================
// Schedule Templates (Cykliczne szablony grafiku) Page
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
  NumberInput,
  TextInput,
  Skeleton,
  Alert,
  SimpleGrid,
  Menu,
  Tabs,
  Table,
  Divider,
  Checkbox,
  Input,
} from '@mantine/core';
import { DatePickerInput, TimeInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IconPlus,
  IconEdit,
  IconTrash,
  IconDots,
  IconAlertCircle,
  IconRefresh,
  IconTrashX,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';

dayjs.locale('pl');

const DAY_NAMES = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];

interface TemplateFormValues {
  service_id: string;
  staff_id: string;
  days_of_week: string[];
  start_time: string;
  end_time: string;
  interval_min: number | '';
  horizon_weeks: number | '';
  end_date: Date | null;
}

interface ExceptionFormValues {
  staff_id: string;
  date_from: Date | null;
  date_to: Date | null;
  reason: string;
}

// Poniedziałek jako pierwszy dzień tygodnia
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So'];

interface StaffGroup {
  staffId: string;
  staffName: string;
  templates: any[];
}

/** Jeden kafelek na pracownicę: grupujemy szablony po staff_id */
function groupByStaff(templates: any[]): StaffGroup[] {
  const map = new Map<string, StaffGroup>();
  for (const t of templates) {
    const group: StaffGroup = map.get(t.staff_id) ?? {
      staffId: t.staff_id,
      staffName: t.staff?.name ?? '—',
      templates: [],
    };
    group.templates.push(t);
    map.set(t.staff_id, group);
  }
  return [...map.values()].sort((x, y) => x.staffName.localeCompare(y.staffName, 'pl'));
}

function TemplateRow({
  template,
  isDeleted,
  onEdit,
  onDelete,
  onRestore,
  onPermanentDelete,
}: {
  template: any;
  isDeleted: boolean;
  onEdit: (template: any) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
}) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Group gap="xs">
        <Badge variant="light" w={40} px={0}>{DAY_SHORT[template.day_of_week]}</Badge>
        <Text size="sm">
          {template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)}
        </Text>
        {template.interval_min && (
          <Badge variant="light" color="gray" size="sm">co {template.interval_min} min</Badge>
        )}
        {template.end_date && (
          <Badge variant="light" color="orange" size="sm">
            do {dayjs(template.end_date).format('D.MM.YYYY')}
          </Badge>
        )}
      </Group>
      <Menu shadow="md" width={200}>
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" size="sm">
            <IconDots size={14} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {isDeleted ? (
            <>
              <Menu.Item leftSection={<IconRefresh size={14} />} onClick={() => onRestore(template.id)}>
                Przywróć
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item color="red" leftSection={<IconTrashX size={14} />} onClick={() => onPermanentDelete(template.id)}>
                Usuń trwale
              </Menu.Item>
            </>
          ) : (
            <>
              <Menu.Item leftSection={<IconEdit size={14} />} onClick={() => onEdit(template)}>
                Edytuj
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={() => onDelete(template.id)}>
                Usuń
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

function StaffTemplatesCard({
  group,
  isDeleted,
  onEdit,
  onDelete,
  onRestore,
  onPermanentDelete,
}: {
  group: StaffGroup;
  isDeleted: boolean;
  onEdit: (template: any) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
}) {
  // Zabieg -> szablony posortowane po dniu tygodnia (od poniedziałku)
  const byService = new Map<string, { name: string; templates: any[] }>();
  for (const t of group.templates) {
    const entry: { name: string; templates: any[] } = byService.get(t.service_id) ?? {
      name: t.service?.name ?? '—',
      templates: [],
    };
    entry.templates.push(t);
    byService.set(t.service_id, entry);
  }
  const services = [...byService.values()].sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  return (
    <Card withBorder radius="md" padding="md" style={isDeleted ? { opacity: 0.7 } : undefined}>
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{group.staffName}</Text>
        <Badge variant="light" color="gray">{group.templates.length} szablonów</Badge>
      </Group>

      <Stack gap="sm">
        {services.map((service) => (
          <div key={service.name + service.templates[0].id}>
            <Text size="sm" c="dimmed" mb={4}>{service.name}</Text>
            <Stack gap={4}>
              {service.templates
                .sort(
                  (x, y) =>
                    DAY_ORDER.indexOf(x.day_of_week) - DAY_ORDER.indexOf(y.day_of_week) ||
                    x.start_time.localeCompare(y.start_time)
                )
                .map((template) => (
                  <TemplateRow
                    key={template.id}
                    template={template}
                    isDeleted={isDeleted}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onRestore={onRestore}
                    onPermanentDelete={onPermanentDelete}
                  />
                ))}
            </Stack>
          </div>
        ))}
      </Stack>
    </Card>
  );
}

export default function ScheduleTemplatesPage() {
  const queryClient = useQueryClient();

  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingTemplate, setEditingTemplate] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<string | null>('active');

  const [exceptionModalOpened, { open: openExceptionModal, close: closeExceptionModal }] = useDisclosure(false);

  const form = useForm<TemplateFormValues>({
    initialValues: {
      service_id: '',
      staff_id: '',
      days_of_week: ['1'],
      start_time: '09:00',
      end_time: '17:00',
      interval_min: '',
      horizon_weeks: '',
      end_date: null,
    },
    validate: {
      service_id: (value) => (value ? null : 'Wybierz zabieg'),
      staff_id: (value) => (value ? null : 'Wybierz pracownicę'),
      days_of_week: (value) => (value.length > 0 ? null : 'Wybierz co najmniej jeden dzień'),
      start_time: (value) => (value ? null : 'Wprowadź godzinę rozpoczęcia'),
      end_time: (value) => (value ? null : 'Wprowadź godzinę zakończenia'),
    },
  });

  const exceptionForm = useForm<ExceptionFormValues>({
    initialValues: {
      staff_id: '',
      date_from: null,
      date_to: null,
      reason: '',
    },
    validate: {
      date_from: (value) => (value ? null : 'Wybierz datę początkową'),
      date_to: (value, values) =>
        !value ? 'Wybierz datę końcową' : value < (values.date_from ?? value) ? 'Data końcowa musi być po dacie początkowej' : null,
    },
  });

  const { data: activeData, isLoading: activeLoading, error: activeError } = useQuery({
    queryKey: ['schedule-templates', 'active'],
    queryFn: () => apiClient.getScheduleTemplates('active'),
  });

  const { data: deletedData, isLoading: deletedLoading, error: deletedError } = useQuery({
    queryKey: ['schedule-templates', 'deleted'],
    queryFn: () => apiClient.getScheduleTemplates('deleted'),
  });

  const { data: exceptionsData, isLoading: exceptionsLoading } = useQuery({
    queryKey: ['schedule-exceptions'],
    queryFn: () => apiClient.getScheduleExceptions(),
  });

  const { data: tenantData } = useQuery({
    queryKey: ['tenant'],
    queryFn: apiClient.getTenant,
  });
  const defaultHorizonWeeks: number =
    (tenantData as any)?.tenant?.settings?.scheduling?.generationHorizonWeeks ?? 8;

  const { data: servicesData } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices('active'),
  });

  const { data: allStaffData } = useQuery({
    queryKey: ['staff', 'active'],
    queryFn: () => apiClient.getStaff('active'),
  });

  const { data: qualifiedStaffData } = useQuery({
    queryKey: ['staff', 'active', form.values.service_id],
    queryFn: () => apiClient.getStaff('active', form.values.service_id),
    enabled: !!form.values.service_id,
  });

  const createMutation = useMutation({
    mutationFn: (values: TemplateFormValues) =>
      apiClient.createScheduleTemplate({
        service_id: values.service_id,
        staff_id: values.staff_id,
        days_of_week: values.days_of_week.map(Number),
        start_time: values.start_time,
        end_time: values.end_time,
        interval_min: values.interval_min === '' ? undefined : values.interval_min,
        horizon_weeks: values.horizon_weeks === '' ? null : values.horizon_weeks,
        end_date: values.end_date ? dayjs(values.end_date).format('YYYY-MM-DD') : null,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      notifications.show({
        title: 'Sukces',
        message: `Zapisano ${data.templates?.length ?? 1} szablon(y). Wygenerowano ${data.generated} terminów.`,
        color: 'green',
      });
      closeModal();
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się dodać szablonu',
        color: 'red',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: TemplateFormValues }) => {
      const { days_of_week, end_date, ...rest } = values;
      return apiClient.updateScheduleTemplate(id, {
        ...rest,
        day_of_week: Number(days_of_week[0]),
        interval_min: values.interval_min === '' ? null : values.interval_min,
        horizon_weeks: values.horizon_weeks === '' ? null : values.horizon_weeks,
        end_date: end_date ? dayjs(end_date).format('YYYY-MM-DD') : null,
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      notifications.show({
        title: 'Sukces',
        message: `Szablon zaktualizowany. Wygenerowano ${data.generated} nowych terminów.`,
        color: 'green',
      });
      closeModal();
      setEditingTemplate(null);
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zaktualizować szablonu',
        color: 'red',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteScheduleTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      notifications.show({ title: 'Sukces', message: 'Szablon został przeniesiony do usuniętych', color: 'green' });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się usunąć szablonu',
        color: 'red',
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: apiClient.restoreScheduleTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      notifications.show({ title: 'Sukces', message: 'Szablon został przywrócony', color: 'green' });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się przywrócić szablonu',
        color: 'red',
      });
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: apiClient.permanentDeleteScheduleTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      notifications.show({ title: 'Sukces', message: 'Szablon został trwale usunięty', color: 'green' });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się trwale usunąć szablonu',
        color: 'red',
      });
    },
  });

  const createExceptionMutation = useMutation({
    mutationFn: (values: ExceptionFormValues) =>
      apiClient.createScheduleException({
        staff_id: values.staff_id || null,
        date_from: dayjs(values.date_from).format('YYYY-MM-DD'),
        date_to: dayjs(values.date_to).format('YYYY-MM-DD'),
        reason: values.reason || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule-exceptions'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      notifications.show({ title: 'Sukces', message: 'Wyjątek został dodany', color: 'green' });
      closeExceptionModal();
      exceptionForm.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się dodać wyjątku',
        color: 'red',
      });
    },
  });

  const deleteExceptionMutation = useMutation({
    mutationFn: apiClient.deleteScheduleException,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule-exceptions'] });
      notifications.show({ title: 'Sukces', message: 'Wyjątek został usunięty', color: 'green' });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się usunąć wyjątku',
        color: 'red',
      });
    },
  });

  const handleEdit = (template: any) => {
    setEditingTemplate(template);
    form.setValues({
      service_id: template.service_id,
      staff_id: template.staff_id,
      days_of_week: [String(template.day_of_week)],
      start_time: template.start_time.slice(0, 5),
      end_time: template.end_time.slice(0, 5),
      interval_min: template.interval_min ?? '',
      horizon_weeks: template.horizon_weeks ?? '',
      end_date: template.end_date ? dayjs(template.end_date).toDate() : null,
    });
    openModal();
  };

  const handleAdd = () => {
    setEditingTemplate(null);
    form.reset();
    // Domyślna liczba tygodni pochodzi z ustawień salonu
    form.setFieldValue('horizon_weeks', defaultHorizonWeeks);
    openModal();
  };

  const handleSubmit = (values: TemplateFormValues) => {
    if (editingTemplate) {
      updateMutation.mutate({ id: editingTemplate.id, values });
    } else {
      createMutation.mutate(values);
    }
  };

  const handleModalClose = () => {
    closeModal();
    setEditingTemplate(null);
    form.reset();
  };

  const handleExceptionModalClose = () => {
    closeExceptionModal();
    exceptionForm.reset();
  };

  const error = activeError || deletedError;
  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować szablonów grafiku
        </Alert>
      </Container>
    );
  }

  const activeTemplates = activeData?.templates || [];
  const deletedTemplates = deletedData?.templates || [];
  const isLoading = activeLoading || deletedLoading;
  const exceptions = exceptionsData?.exceptions || [];

  const serviceOptions = servicesData?.services.map((s: any) => ({
    value: s.id,
    label: `${s.name} (${s.duration_min} min)`,
  })) || [];

  const qualifiedStaffOptions = qualifiedStaffData?.staff.map((s: any) => ({
    value: s.id,
    label: s.name,
  })) || [];

  const allStaffOptions = allStaffData?.staff.map((s: any) => ({
    value: s.id,
    label: s.name,
  })) || [];

  const dayOfWeekOptions = DAY_NAMES.map((label, i) => ({ value: String(i), label }));

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <div>
          <Title order={1}>Grafik 🔁</Title>
          <Text c="dimmed" mt="xs">
            Zdefiniuj godziny pracy tygodniowo — system sam dogeneruje terminy na kolejne tygodnie
          </Text>
        </div>

        <Group justify="space-between">
          <Title order={3}>Szablony tygodniowe</Title>
          <Button leftSection={<IconPlus size={16} />} onClick={handleAdd}>
            Dodaj szablon
          </Button>
        </Group>

        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="active">Aktywne ({activeTemplates.length})</Tabs.Tab>
            <Tabs.Tab value="deleted" color="red">Usunięte ({deletedTemplates.length})</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="active" pt="md">
            {isLoading ? (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {[1, 2, 3].map((i) => <Skeleton key={i} height={90} radius="md" />)}
              </SimpleGrid>
            ) : activeTemplates.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">
                  Nie masz jeszcze żadnych szablonów. Dodaj pierwszy! 🎉
                </Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {groupByStaff(activeTemplates).map((group) => (
                  <StaffTemplatesCard
                    key={group.staffId}
                    group={group}
                    isDeleted={false}
                    onEdit={handleEdit}
                    onDelete={(id) => deleteMutation.mutate(id)}
                    onRestore={(id) => restoreMutation.mutate(id)}
                    onPermanentDelete={(id) => permanentDeleteMutation.mutate(id)}
                  />
                ))}
              </SimpleGrid>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="deleted" pt="md">
            {isLoading ? (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {[1, 2, 3].map((i) => <Skeleton key={i} height={90} radius="md" />)}
              </SimpleGrid>
            ) : deletedTemplates.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">Brak usuniętych szablonów 🗑️</Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {groupByStaff(deletedTemplates).map((group) => (
                  <StaffTemplatesCard
                    key={group.staffId}
                    group={group}
                    isDeleted={true}
                    onEdit={handleEdit}
                    onDelete={(id) => deleteMutation.mutate(id)}
                    onRestore={(id) => restoreMutation.mutate(id)}
                    onPermanentDelete={(id) => permanentDeleteMutation.mutate(id)}
                  />
                ))}
              </SimpleGrid>
            )}
          </Tabs.Panel>
        </Tabs>

        <Divider />

        <Group justify="space-between">
          <Title order={3}>Wyjątki (urlopy, dni wolne)</Title>
          <Button leftSection={<IconPlus size={16} />} onClick={openExceptionModal} variant="light">
            Dodaj wyjątek
          </Button>
        </Group>

        {exceptionsLoading ? (
          <Skeleton height={80} radius="md" />
        ) : exceptions.length === 0 ? (
          <Card withBorder radius="md" padding="xl">
            <Text ta="center" c="dimmed">Brak wyjątków — grafik działa zgodnie z szablonami</Text>
          </Card>
        ) : (
          <Card withBorder radius="md" padding={0}>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Zakres dat</Table.Th>
                  <Table.Th>Dotyczy</Table.Th>
                  <Table.Th>Powód</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {exceptions.map((exception: any) => (
                  <Table.Tr key={exception.id}>
                    <Table.Td>
                      {dayjs(exception.date_from).format('DD.MM.YYYY')} – {dayjs(exception.date_to).format('DD.MM.YYYY')}
                    </Table.Td>
                    <Table.Td>
                      {exception.staff?.name ? (
                        <Badge variant="light">{exception.staff.name}</Badge>
                      ) : (
                        <Badge variant="light" color="gray">Cały salon</Badge>
                      )}
                    </Table.Td>
                    <Table.Td>{exception.reason || '—'}</Table.Td>
                    <Table.Td>
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        onClick={() => deleteExceptionMutation.mutate(exception.id)}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        )}
      </Stack>

      {/* Add/Edit Template Modal */}
      <Modal
        opened={modalOpened}
        onClose={handleModalClose}
        title={editingTemplate ? 'Edytuj szablon' : 'Dodaj szablon'}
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

            {editingTemplate ? (
              <Select
                label="Dzień tygodnia"
                data={dayOfWeekOptions}
                required
                allowDeselect={false}
                value={form.values.days_of_week[0] ?? null}
                onChange={(v) => form.setFieldValue('days_of_week', v ? [v] : [])}
              />
            ) : (
              <Input.Wrapper
                label="Dni tygodnia"
                required
                error={form.errors.days_of_week}
              >
                <Stack gap={6} mt={6}>
                  <Checkbox
                    label="Cały tydzień"
                    checked={form.values.days_of_week.length === 7}
                    indeterminate={
                      form.values.days_of_week.length > 0 && form.values.days_of_week.length < 7
                    }
                    onChange={(e) =>
                      form.setFieldValue(
                        'days_of_week',
                        e.currentTarget.checked ? dayOfWeekOptions.map((o) => o.value) : []
                      )
                    }
                  />
                  <Checkbox.Group
                    value={form.values.days_of_week}
                    onChange={(v) => form.setFieldValue('days_of_week', v)}
                  >
                    <Group gap="md">
                      {/* Poniedziałek jako pierwszy dzień tygodnia */}
                      {[1, 2, 3, 4, 5, 6, 0].map((i) => (
                        <Checkbox key={i} value={String(i)} label={DAY_NAMES[i]} />
                      ))}
                    </Group>
                  </Checkbox.Group>
                </Stack>
              </Input.Wrapper>
            )}

            <Group grow>
              <TimeInput label="Od godziny" required {...form.getInputProps('start_time')} />
              <TimeInput label="Do godziny" required {...form.getInputProps('end_time')} />
            </Group>

            <NumberInput
              label="Odstęp między terminami (min)"
              description="Puste = domyślnie czas trwania zabiegu"
              min={5}
              max={480}
              {...form.getInputProps('interval_min')}
            />

            <NumberInput
              label="Liczba tygodni generowania terminów"
              description={`Domyślnie z ustawień salonu (${defaultHorizonWeeks}). Puste = zawsze wartość z ustawień.`}
              placeholder={String(defaultHorizonWeeks)}
              min={1}
              max={26}
              allowDecimal={false}
              {...form.getInputProps('horizon_weeks')}
            />

            <DatePickerInput
              label="Data końcowa (opcjonalnie)"
              description="Po tej dacie (włącznie) terminy nie będą już generowane. Puste = bez końca."
              placeholder="Brak"
              clearable
              minDate={new Date()}
              locale="pl"
              {...form.getInputProps('end_date')}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={handleModalClose}>Anuluj</Button>
              <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
                {editingTemplate ? 'Zapisz' : 'Dodaj'}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Add Exception Modal */}
      <Modal
        opened={exceptionModalOpened}
        onClose={handleExceptionModalClose}
        title="Dodaj wyjątek"
        size="md"
      >
        <form onSubmit={exceptionForm.onSubmit((values) => createExceptionMutation.mutate(values))}>
          <Stack>
            <Select
              label="Dotyczy"
              data={[{ value: '', label: 'Cały salon' }, ...allStaffOptions]}
              {...exceptionForm.getInputProps('staff_id')}
            />

            <Group grow>
              <DatePickerInput
                label="Od dnia"
                placeholder="Wybierz datę"
                required
                minDate={new Date()}
                locale="pl"
                {...exceptionForm.getInputProps('date_from')}
              />
              <DatePickerInput
                label="Do dnia"
                placeholder="Wybierz datę"
                required
                minDate={exceptionForm.values.date_from ?? new Date()}
                locale="pl"
                {...exceptionForm.getInputProps('date_to')}
              />
            </Group>

            <TextInput
              label="Powód (opcjonalnie)"
              placeholder="Np. Urlop, Święto"
              {...exceptionForm.getInputProps('reason')}
            />

            <Alert color="yellow" variant="light">
              Istniejące wolne terminy w tym okresie zostaną usunięte. Jeśli są już potwierdzone wizyty, zapis zostanie zablokowany.
            </Alert>

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={handleExceptionModalClose}>Anuluj</Button>
              <Button type="submit" loading={createExceptionMutation.isPending}>Dodaj</Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Container>
  );
}
