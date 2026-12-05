'use client';

// =============================================================================
// Staff (Pracownicy) Page
// =============================================================================

import { useEffect, useState } from 'react';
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
  Checkbox,
  Skeleton,
  Alert,
  SimpleGrid,
  Menu,
  Tabs,
  Loader,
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
  IconRefresh,
  IconTrashX,
  IconChecklist,
} from '@tabler/icons-react';
import { apiClient } from '@/lib/api';

interface StaffFormValues {
  name: string;
  service_ids: string[];
}

function StaffCard({
  staff,
  isDeleted,
  onEdit,
  onDelete,
  onRestore,
  onPermanentDelete,
  onManageServices,
}: {
  staff: any;
  isDeleted: boolean;
  onEdit: (staff: any) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
  onManageServices: (staff: any) => void;
}) {
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);

  return (
    <Card withBorder radius="md" padding="md" style={isDeleted ? { opacity: 0.7 } : undefined}>
      <Group justify="space-between" mb="xs">
        <Text fw={600}>{staff.name}</Text>
        <Group gap="xs">
          {isDeleted ? (
            <Badge color="red" variant="light">
              Usunięta
            </Badge>
          ) : !staff.active ? (
            <Badge color="gray" variant="light">
              Nieaktywna
            </Badge>
          ) : null}
          <Menu shadow="md" width={200}>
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
                    onClick={() => onRestore(staff.id)}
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
                    onClick={() => onEdit(staff)}
                  >
                    Edytuj
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconChecklist size={14} />}
                    onClick={() => onManageServices(staff)}
                  >
                    Zarządzaj zabiegami
                  </Menu.Item>
                  <Menu.Divider />
                  <Menu.Item
                    color="red"
                    leftSection={<IconTrash size={14} />}
                    onClick={() => onDelete(staff.id)}
                  >
                    Usuń
                  </Menu.Item>
                </>
              )}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      <Group gap={6}>
        {(staff.services ?? []).length === 0 ? (
          <Text size="sm" c="dimmed">Brak przypisanych zabiegów</Text>
        ) : (
          (staff.services as Array<{ id: string; name: string }>).map((service) => (
            <Badge key={service.id} variant="light" color="pink" size="sm">
              {service.name}
            </Badge>
          ))
        )}
      </Group>

      {/* Permanent Delete Confirmation Modal */}
      <Modal
        opened={confirmPermanentDelete}
        onClose={() => setConfirmPermanentDelete(false)}
        title="Trwałe usunięcie pracownicy"
        size="sm"
      >
        <Stack>
          <Text size="sm">
            Czy na pewno chcesz <strong>trwale usunąć</strong> pracownicę "{staff.name}"?
          </Text>
          <Alert color="red" variant="light">
            Ta operacja jest nieodwracalna! Pracownica zniknie z systemu na zawsze.
          </Alert>
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setConfirmPermanentDelete(false)}>
              Anuluj
            </Button>
            <Button
              color="red"
              onClick={() => {
                onPermanentDelete(staff.id);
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

export default function StaffPage() {
  const queryClient = useQueryClient();
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [editingStaff, setEditingStaff] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<string | null>('active');

  const [servicesModalOpened, { open: openServicesModal, close: closeServicesModal }] = useDisclosure(false);
  const [managingStaff, setManagingStaff] = useState<any | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  const form = useForm<StaffFormValues>({
    initialValues: {
      name: '',
      service_ids: [],
    },
    validate: {
      name: (value) => (value.length >= 2 ? null : 'Nazwa jest za krótka'),
    },
  });

  // Fetch active staff
  const { data: activeData, isLoading: activeLoading, error: activeError } = useQuery({
    queryKey: ['staff', 'active'],
    queryFn: () => apiClient.getStaff('active'),
  });

  // Fetch deleted staff
  const { data: deletedData, isLoading: deletedLoading, error: deletedError } = useQuery({
    queryKey: ['staff', 'deleted'],
    queryFn: () => apiClient.getStaff('deleted'),
  });

  // All active services (for the "manage services" checklist)
  const { data: servicesData, isLoading: servicesLoading } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices('active'),
    enabled: servicesModalOpened || (modalOpened && !editingStaff),
  });

  // Current service assignments for the staff member being managed
  const { data: staffServicesData, isLoading: staffServicesLoading } = useQuery({
    queryKey: ['staff', 'services', managingStaff?.id],
    queryFn: () => apiClient.getStaffServices(managingStaff!.id),
    enabled: servicesModalOpened && !!managingStaff,
  });

  useEffect(() => {
    if (staffServicesData) {
      setSelectedServiceIds(staffServicesData.service_ids);
    }
  }, [staffServicesData]);

  const createMutation = useMutation({
    mutationFn: (values: StaffFormValues) => apiClient.createStaff(values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Pracownica została dodana',
        color: 'green',
      });
      closeModal();
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się dodać pracownicy',
        color: 'red',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: StaffFormValues }) =>
      apiClient.updateStaff(id, { name: values.name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Dane pracownicy zostały zaktualizowane',
        color: 'green',
      });
      closeModal();
      setEditingStaff(null);
      form.reset();
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zaktualizować danych',
        color: 'red',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteStaff,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Pracownica została przeniesiona do usuniętych',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się usunąć pracownicy',
        color: 'red',
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: apiClient.restoreStaff,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Pracownica została przywrócona',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się przywrócić pracownicy',
        color: 'red',
      });
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: apiClient.permanentDeleteStaff,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Pracownica została trwale usunięta',
        color: 'green',
      });
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się trwale usunąć pracownicy',
        color: 'red',
      });
    },
  });

  const updateServicesMutation = useMutation({
    mutationFn: ({ id, serviceIds }: { id: string; serviceIds: string[] }) =>
      apiClient.updateStaffServices(id, serviceIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      notifications.show({
        title: 'Sukces',
        message: 'Przypisania zabiegów zostały zapisane',
        color: 'green',
      });
      closeServicesModal();
      setManagingStaff(null);
    },
    onError: (error) => {
      notifications.show({
        title: 'Błąd',
        message: error instanceof Error ? error.message : 'Nie udało się zapisać przypisań',
        color: 'red',
      });
    },
  });

  const handleEdit = (staff: any) => {
    setEditingStaff(staff);
    form.setValues({ name: staff.name, service_ids: [] });
    openModal();
  };

  const handleSubmit = (values: StaffFormValues) => {
    if (editingStaff) {
      updateMutation.mutate({ id: editingStaff.id, values });
    } else {
      createMutation.mutate(values);
    }
  };

  const handleModalClose = () => {
    closeModal();
    setEditingStaff(null);
    form.reset();
  };

  const handleManageServices = (staff: any) => {
    setManagingStaff(staff);
    setSelectedServiceIds([]);
    openServicesModal();
  };

  const handleServicesModalClose = () => {
    closeServicesModal();
    setManagingStaff(null);
  };

  const error = activeError || deletedError;
  if (error) {
    return (
      <Container size="lg" py="xl">
        <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
          Nie udało się załadować pracownic
        </Alert>
      </Container>
    );
  }

  const activeStaff = activeData?.staff || [];
  const deletedStaff = deletedData?.staff || [];
  const isLoading = activeLoading || deletedLoading;
  const services = servicesData?.services || [];

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Group justify="space-between">
          <div>
            <Title order={1}>Pracownicy 👩‍💼</Title>
            <Text c="dimmed" mt="xs">
              Zarządzaj pracownicami salonu i zabiegami, które wykonują
            </Text>
          </div>
          <Button leftSection={<IconPlus size={16} />} onClick={openModal}>
            Dodaj pracownicę
          </Button>
        </Group>

        <Tabs value={activeTab} onChange={setActiveTab}>
          <Tabs.List>
            <Tabs.Tab value="active">
              Aktywni ({activeStaff.length})
            </Tabs.Tab>
            <Tabs.Tab value="deleted" color="red">
              Usunięci ({deletedStaff.length})
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="active" pt="md">
            {isLoading ? (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} height={80} radius="md" />
                ))}
              </SimpleGrid>
            ) : activeStaff.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">
                  Nie masz jeszcze żadnych pracownic. Dodaj pierwszą! 🎉
                </Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {activeStaff.map((staff: any) => (
                  <StaffCard
                    key={staff.id}
                    staff={staff}
                    isDeleted={false}
                    onEdit={handleEdit}
                    onDelete={(id) => deleteMutation.mutate(id)}
                    onRestore={(id) => restoreMutation.mutate(id)}
                    onPermanentDelete={(id) => permanentDeleteMutation.mutate(id)}
                    onManageServices={handleManageServices}
                  />
                ))}
              </SimpleGrid>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="deleted" pt="md">
            {isLoading ? (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} height={80} radius="md" />
                ))}
              </SimpleGrid>
            ) : deletedStaff.length === 0 ? (
              <Card withBorder radius="md" padding="xl">
                <Text ta="center" c="dimmed">
                  Brak usuniętych pracownic 🗑️
                </Text>
              </Card>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {deletedStaff.map((staff: any) => (
                  <StaffCard
                    key={staff.id}
                    staff={staff}
                    isDeleted={true}
                    onEdit={handleEdit}
                    onDelete={(id) => deleteMutation.mutate(id)}
                    onRestore={(id) => restoreMutation.mutate(id)}
                    onPermanentDelete={(id) => permanentDeleteMutation.mutate(id)}
                    onManageServices={handleManageServices}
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
        title={editingStaff ? 'Edytuj pracownicę' : 'Dodaj pracownicę'}
        size="md"
      >
        <form onSubmit={form.onSubmit(handleSubmit)}>
          <Stack>
            <TextInput
              label="Imię pracownicy"
              placeholder="Np. Anna"
              required
              {...form.getInputProps('name')}
            />

            {!editingStaff && (
              services.length === 0 ? (
                <Text size="sm" c="dimmed">
                  Nie masz jeszcze zabiegów — zabiegi możesz przypisać później.
                </Text>
              ) : (
                <Checkbox.Group
                  label="Zabiegi, które wykonuje"
                  description="Możesz je też zmienić później w „Zarządzaj zabiegami”"
                  {...form.getInputProps('service_ids')}
                >
                  <Stack gap="xs" mt="xs">
                    {services.map((service: any) => (
                      <Checkbox key={service.id} value={service.id} label={service.name} />
                    ))}
                  </Stack>
                </Checkbox.Group>
              )
            )}

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={handleModalClose}>
                Anuluj
              </Button>
              <Button
                type="submit"
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {editingStaff ? 'Zapisz' : 'Dodaj'}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Manage Services Modal */}
      <Modal
        opened={servicesModalOpened}
        onClose={handleServicesModalClose}
        title={`Zarządzaj zabiegami dla ${managingStaff?.name ?? ''}`}
        size="md"
      >
        {servicesLoading || staffServicesLoading ? (
          <Stack align="center" py="md">
            <Loader size="sm" />
          </Stack>
        ) : services.length === 0 ? (
          <Text c="dimmed" size="sm">
            Nie masz jeszcze żadnych zabiegów. Dodaj je najpierw w zakładce "Zabiegi".
          </Text>
        ) : (
          <Stack>
            <Checkbox.Group
              value={selectedServiceIds}
              onChange={setSelectedServiceIds}
              label="Które zabiegi może wykonywać ta pracownica?"
            >
              <Stack gap="xs" mt="xs">
                {services.map((service: any) => (
                  <Checkbox key={service.id} value={service.id} label={service.name} />
                ))}
              </Stack>
            </Checkbox.Group>

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={handleServicesModalClose}>
                Anuluj
              </Button>
              <Button
                onClick={() =>
                  managingStaff &&
                  updateServicesMutation.mutate({ id: managingStaff.id, serviceIds: selectedServiceIds })
                }
                loading={updateServicesMutation.isPending}
              >
                Zapisz
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Container>
  );
}
