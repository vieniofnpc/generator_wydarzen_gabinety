'use client';

// =============================================================================
// Services (Zabiegi) Page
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
  TextInput,
  Textarea,
  NumberInput,
  Switch,
  Skeleton,
  Alert,
  SimpleGrid,
  Menu,
  Tabs,
} from '@mantine/core';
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
  IconClock,
  IconCurrencyZloty,
  IconRefresh,
  IconTrashX,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';

interface ServiceFormValues {
  name: string;
  duration_min: number;
  buffer_min: number;
  prep_notes: string;
  price: number | '';
  show_price: boolean;
}

function ServiceCard({
  service,
  isDeleted,
  onEdit,
  onDelete,
  onRestore,
  onPermanentDelete,
}: {
  service: any;
  isDeleted: boolean;
  onEdit: (service: any) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
}) {
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);

  return (
    <Card withBorder radius="md" padding="md" style={isDeleted ? { opacity: 0.7 } : undefined}>
      <Group justify="space-between" mb="xs">
        <Text fw={600}>{service.name}</Text>
        <Group gap="xs">
          {isDeleted ? (
            <Badge color="red" variant="light">
              Usunięty
            </Badge>
          ) : !service.active ? (
            <Badge color="gray" variant="light">
              Nieaktywny
            </Badge>
          ) : null}
          <Menu shadow="md" width={180}>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray">
                <IconDots size={16} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {isDeleted ? (
                <>
                  <Menu.Item
                    leftSection={<IconRefresh size={14} />}
                    onClick={() => onRestore(service.id)}
                  >
                    Przywróć
                  </Menu.Item>
                  <Menu.Divider />
                  <Menu.Item
                    color="red"
                    leftSection={<IconTrashX size={14} />}
                    onClick={() => setConfirmPermanentDelete(true)}
                  >
                    Usuń trwale
                  </Menu.Item>
                </>
              ) : (
                <>
                  <Menu.Item
                    leftSection={<IconEdit size={14} />}
                    onClick={() => onEdit(service)}
                  >
                    Edytuj
                  </Menu.Item>
                  <Menu.Divider />
                  <Menu.Item
                    color="red"
                    leftSection={<IconTrash size={14} />}
                    onClick={() => onDelete(service.id)}
                  >
                    Usuń
                  </Menu.Item>
                </>
              )}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      <Group gap="lg" mt="md">
        <Group gap="xs">
          <IconClock size={16} color="var(--mantine-color-dimmed)" />
          <Text size="sm" c="dimmed">
            {service.duration_min} min
            {service.buffer_min > 0 && ` + ${service.buffer_min} min przerwy`}
          </Text>
        </Group>
        {service.prep_notes && (
          <Badge variant="light" color="teal">
            Wskazówki dla klientki
          </Badge>
        )}
        {service.price && (
          <Group gap="xs">
            <IconCurrencyZloty size={16} color="var(--mantine-color-dimmed)" />
            <Text size="sm" c="dimmed">
              {service.price} zł
              {!service.show_price && ' (ukryta)'}
            </Text>
          </Group>
        )}
      </Group>

      {/* Permanent Delete Confirmation Modal */}
      <Modal
        opened={confirmPermanentDelete}
        onClose={() => setConfirmPermanentDelete(false)}
        title="Trwałe usunięcie zabiegu"
        size="sm"
      >
        <Stack>
          <Text size="sm">
            Czy na pewno chcesz <strong>trwale usunąć</strong> zabieg "{service.name}"?
          </Text>
          <Alert color="red" variant="light">
            Ta operacja jest nieodwracalna! Zabieg zniknie z systemu na zawsze.
          </Alert>
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setConfirmPermanentDelete(false)}>
              Anuluj
            </Button>
            <Button
              color="red"
              onClick={() => {
                onPermanentDelete(service.id);
                setConfirmPermanentDelete(false);
              }}
            >
              Usuń trwale
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

export default function ServicesPage() {
  const queryClient = useQueryClient();
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingService, setEditingService] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<string | null>('active');

  const form = useForm<ServiceFormValues>({
    initialValues: {
      name: '',
      duration_min: 60,
      buffer_min: 0,
      prep_notes: '',
      price: '',
      show_price: true,
    },
    validate: {
      name: (value) => (value.length >= 2 ? null : 'Nazwa jest za krótka'),
      duration_min: (value) => (value >= 5 ? null : 'Minimum 5 minut'),
    },
  });

  // Fetch active services
  const { data: activeData, isLoading: activeLoading, error: activeError } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices('active'),
  });

  // Fetch deleted services
  const { data: deletedData, isLoading: deletedLoading, error: deletedError } = useQuery({
    queryKey: ['services', 'deleted'],
    queryFn: () => apiClient.getServices('deleted'),
  });

  const createMutation = useMutation({
    mutationFn: (values: ServiceFormValues) =>
      apiClient.createService({
        name: values.name,
        duration_min: values.duration_min,
        buffer_min: values.buffer_min,
        prep_notes: values.prep_notes,
        price: values.price === '' ? undefined : values.price,
        show_price: values.show_price,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      notifications.show({
        title: 'Sukces',
        message: 'Zabieg został dodany',
        color: 'green',
      });
      closeModal();
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się dodać zabiegu',
        color: 'red',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: Partial<ServiceFormValues> }) =>
      apiClient.updateService(id, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      notifications.show({
        title: 'Sukces',
        message: 'Zabieg został zaktualizowany',
        color: 'green',
      });
      closeModal();
      setEditingService(null);
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zaktualizować zabiegu',
        color: 'red',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteService,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      notifications.show({
        title: 'Sukces',
        message: 'Zabieg został przeniesiony do usuniętych',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się usunąć zabiegu',
        color: 'red',
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: apiClient.restoreService,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      notifications.show({
        title: 'Sukces',
        message: 'Zabieg został przywrócony',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się przywrócić zabiegu',
        color: 'red',
      });
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: apiClient.permanentDeleteService,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['services'] });
      notifications.show({
        title: 'Sukces',
        message: 'Zabieg został trwale usunięty',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się trwale usunąć zabiegu',
        color: 'red',
      });
    },
  });

  const handleEdit = (service: any) => {
    setEditingService(service);
    form.setValues({
      name: service.name,
      duration_min: service.duration_min,
      buffer_min: service.buffer_min ?? 0,
      prep_notes: service.prep_notes ?? '',
      price: service.price || '',
      show_price: service.show_price,
    });
    openModal();
  };

  const handleSubmit = (values: ServiceFormValues) => {
    if (editingService) {
      updateMutation.mutate({ id: editingService.id, values });
    } else {
      createMutation.mutate(values);
    }
  };

  const handleModalClose = () => {
    closeModal();
    setEditingService(null);
    form.reset();
  };

  const error = activeError || deletedError;
  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować zabiegów
        </Alert>
      </Container>
    );
  }

  const activeServices = activeData?.services || [];
  const deletedServices = deletedData?.services || [];
  const isLoading = activeLoading || deletedLoading;

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Group justify="space-between">
          <div>
            <Title order={1}>Zabiegi 💅</Title>
            <Text c="dimmed" mt="xs">
              Zarządzaj zabiegami oferowanymi w salonie
            </Text>
          </div>
          <Button leftSection={<IconPlus size={16} />} onClick={openModal}>
            Dodaj zabieg
          </Button>
        </Group>

        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="active">
              Aktywne ({activeServices.length})
            </Tabs.Tab>
            <Tabs.Tab value="deleted" color="red">
              Usunięte ({deletedServices.length})
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="active" pt="md">
            {isLoading ? (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} height={120} radius="md" />
                ))}
              </SimpleGrid>
            ) : activeServices.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">
                  Nie masz jeszcze żadnych aktywnych zabiegów. Dodaj pierwszy! 🎉
                </Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {activeServices.map((service: any) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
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
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} height={120} radius="md" />
                ))}
              </SimpleGrid>
            ) : deletedServices.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">
                  Brak usuniętych zabiegów 🗑️
                </Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {deletedServices.map((service: any) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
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
      </Stack>

      {/* Add/Edit Modal */}
      <Modal
        opened={modalOpened}
        onClose={handleModalClose}
        title={editingService ? 'Edytuj zabieg' : 'Dodaj zabieg'}
        size="md"
      >
        <form onSubmit={form.onSubmit(handleSubmit)}>
          <Stack>
            <TextInput
              label="Nazwa zabiegu"
              placeholder="Np. Manicure hybrydowy"
              required
              {...form.getInputProps('name')}
            />

            <NumberInput
              label="Czas trwania (minuty)"
              placeholder="60"
              min={5}
              max={480}
              required
              {...form.getInputProps('duration_min')}
            />

            <NumberInput
              label="Przerwa po zabiegu (minuty)"
              description="Tyle czasu pracownica potrzebuje po zabiegu, zanim przyjmie kolejną wizytę"
              placeholder="0"
              min={0}
              max={240}
              allowDecimal={false}
              {...form.getInputProps('buffer_min')}
            />

            <Textarea
              label="Informacje dla klientki przed zabiegiem"
              description="Opcjonalnie, np. „Przyjdź bez makijażu. Unikaj opalania 48 h przed.” Wyślemy w potwierdzeniu rezerwacji i w przypomnieniu 24 h przed wizytą."
              placeholder="Np. Przyjdź bez makijażu oczu"
              autosize
              minRows={3}
              maxRows={8}
              maxLength={1000}
              {...form.getInputProps('prep_notes')}
            />

            <NumberInput
              label="Cena (zł)"
              placeholder="Opcjonalnie"
              min={0}
              max={100000}
              decimalScale={2}
              {...form.getInputProps('price')}
            />

            <Switch
              label="Pokazuj cenę klientkom"
              {...form.getInputProps('show_price', { type: 'checkbox' })}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={handleModalClose}>
                Anuluj
              </Button>
              <Button
                type="submit"
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {editingService ? 'Zapisz' : 'Dodaj'}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Container>
  );
}
