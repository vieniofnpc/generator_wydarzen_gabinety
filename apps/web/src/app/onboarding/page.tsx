'use client';

// =============================================================================
// Onboarding Wizard - salon, zabiegi + pracownica, grafik, Facebook
// Kazdy krok zapisuje dane od razu; po odswiezeniu wizard wznawia sie od pierwszego
// niewykonanego kroku (wynika z danych na serwerze).
// =============================================================================

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Center,
  Checkbox,
  Chip,
  Container,
  Group,
  Loader,
  NumberInput,
  Stack,
  Stepper,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconAlertCircle, IconCheck } from '@tabler/icons-react';
import { apiClient } from '@/lib/api';
import { SERVICE_PRESETS } from '@/lib/service-presets';

const STEP_SALON = 0;
const STEP_SERVICES = 1;
const STEP_SCHEDULE = 2;
const STEP_FACEBOOK = 3;
const STEP_DONE = 4;

// 0 = niedziela (jak w szablonach grafiku); kolejnosc wyswietlania od poniedzialku
const DAY_OPTIONS = [
  { value: '1', label: 'Pon' },
  { value: '2', label: 'Wt' },
  { value: '3', label: 'Śr' },
  { value: '4', label: 'Czw' },
  { value: '5', label: 'Pt' },
  { value: '6', label: 'Sob' },
  { value: '0', label: 'Nd' },
];

interface PresetState {
  selected: boolean;
  duration_min: number | '';
  price: number | '';
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [active, setActive] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1: salon
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  // Step 2: services + staff
  const [presets, setPresets] = useState<PresetState[]>(
    SERVICE_PRESETS.map((p) => ({ selected: false, duration_min: p.duration_min, price: p.price }))
  );
  const [staffName, setStaffName] = useState('');

  // Step 3: schedule
  const [days, setDays] = useState<string[]>(['1', '2', '3', '4', '5']);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');

  const { data: tenantData } = useQuery({ queryKey: ['tenant'], queryFn: apiClient.getTenant });
  const { data: servicesData } = useQuery({
    queryKey: ['services', 'active'],
    queryFn: () => apiClient.getServices('active'),
  });
  const { data: staffData } = useQuery({
    queryKey: ['staff', 'active'],
    queryFn: () => apiClient.getStaff('active'),
  });
  const { data: templatesData } = useQuery({
    queryKey: ['schedule-templates', 'active'],
    queryFn: () => apiClient.getScheduleTemplates('active'),
  });

  const tenant = tenantData?.tenant;
  const services: any[] = servicesData?.services ?? [];
  const staff: any[] = staffData?.staff ?? [];
  const templates: any[] = templatesData?.templates ?? [];
  const loaded = tenantData && servicesData && staffData && templatesData;

  // Wznawianie: pierwszy niewykonany krok na podstawie danych z serwera
  useEffect(() => {
    if (!loaded || active !== null) return;
    setName(tenant.name ?? '');
    setAddress(tenant.address ?? '');
    setPhone(tenant.phone ?? '');
    if (services.length > 0 && staff.length > 0) {
      setActive(templates.length > 0 ? STEP_FACEBOOK : STEP_SCHEDULE);
    } else {
      setActive(STEP_SALON);
    }
  }, [loaded, active, tenant, services.length, staff.length, templates.length]);

  if (active === null) {
    return (
      <Center h="100vh">
        <Loader color="slotbotGreen" size="lg" />
      </Center>
    );
  }

  const run = async (action: () => Promise<void>, failure: string) => {
    setSaving(true);
    try {
      await action();
    } catch (error) {
      notifications.show({ color: 'red', title: 'Błąd', message: errorMessage(error, failure) });
    } finally {
      setSaving(false);
    }
  };

  const saveSalon = () =>
    run(async () => {
      await apiClient.updateTenant({
        name: name.trim(),
        ...(address.trim() && { address: address.trim() }),
        phone: phone.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ['tenant'] });
      setActive(STEP_SERVICES);
    }, 'Nie udało się zapisać danych salonu');

  const saveServices = () =>
    run(async () => {
      // Bezpieczne ponowienie po czesciowym bledzie: zabiegi o tej samej nazwie pomijamy
      const existing: any[] = (await apiClient.getServices('active')).services;
      const serviceIds: string[] = [];
      for (let i = 0; i < SERVICE_PRESETS.length; i++) {
        const state = presets[i];
        if (!state.selected) continue;
        const preset = SERVICE_PRESETS[i];
        const found = existing.find((s) => s.name === preset.name);
        if (found) {
          serviceIds.push(found.id);
          continue;
        }
        const { service } = await apiClient.createService({
          name: preset.name,
          duration_min: Number(state.duration_min) || preset.duration_min,
          ...(state.price !== '' && { price: Number(state.price) }),
          show_price: true,
        });
        serviceIds.push(service.id);
      }
      if (staff.length === 0) {
        await apiClient.createStaff({ name: staffName.trim(), service_ids: serviceIds });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['services'] }),
        queryClient.invalidateQueries({ queryKey: ['staff'] }),
      ]);
      setActive(STEP_SCHEDULE);
    }, 'Nie udało się dodać zabiegów');

  const saveSchedule = () =>
    run(async () => {
      const staffMember = staff[0] ?? (await apiClient.getStaff('active')).staff[0];
      const activeServices: any[] = (await apiClient.getServices('active')).services;
      for (const service of activeServices) {
        await apiClient.createScheduleTemplate({
          service_id: service.id,
          staff_id: staffMember.id,
          days_of_week: days.map(Number),
          start_time: startTime,
          end_time: endTime,
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['schedule-templates'] });
      setActive(STEP_FACEBOOK);
    }, 'Nie udało się zapisać grafiku');

  const finish = (status: 'completed' | 'skipped', target: string) =>
    run(async () => {
      await apiClient.updateOnboarding(status);
      await queryClient.invalidateQueries({ queryKey: ['tenant'] });
      router.replace(target);
    }, 'Nie udało się zakończyć konfiguracji');

  const anyPreset = presets.some((p) => p.selected);
  const canSaveServices = (anyPreset || services.length > 0) && (staff.length > 0 || staffName.trim() !== '');
  const canSaveSchedule = days.length > 0 && startTime < endTime;

  return (
    <Container size="sm" py="xl">
      <Stack gap="xl">
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={2}>Skonfiguruj salon w 5 minut</Title>
            <Text c="dimmed" size="sm">
              Po tych krokach klientki mogą rezerwować wizyty przez Messenger.
            </Text>
          </div>
          {active < STEP_DONE && (
            <Button variant="subtle" color="gray" onClick={() => finish('skipped', '/dashboard')} disabled={saving}>
              Pomiń na razie
            </Button>
          )}
        </Group>

        <Stepper active={active} size="sm" allowNextStepsSelect={false}>
          <Stepper.Step label="Salon">
            <Card withBorder mt="md">
              <Stack>
                <TextInput label="Nazwa salonu" required value={name} onChange={(e) => setName(e.currentTarget.value)} />
                <TextInput label="Adres" placeholder="np. ul. Długa 5, Gdańsk" value={address} onChange={(e) => setAddress(e.currentTarget.value)} />
                <TextInput label="Telefon do salonu" description="Bot poda go, gdy nie będzie wolnych terminów" placeholder="np. 600 100 200" value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
                <Group justify="flex-end">
                  <Button onClick={saveSalon} loading={saving} disabled={name.trim() === ''}>
                    Dalej
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stepper.Step>

          <Stepper.Step label="Zabiegi">
            <Card withBorder mt="md">
              <Stack>
                {services.length > 0 ? (
                  <Alert color="green" icon={<IconCheck size={16} />}>
                    Masz już {services.length} zabiegów. Możesz dodać kolejne z listy lub przejść dalej.
                  </Alert>
                ) : (
                  <Text size="sm" c="dimmed">
                    Zaznacz zabiegi, które wykonujesz. Czas i cenę możesz poprawić teraz lub później w zakładce Zabiegi.
                  </Text>
                )}
                {SERVICE_PRESETS.map((preset, i) => (
                  <Group key={preset.name} wrap="nowrap" align="flex-end">
                    <Checkbox
                      style={{ flex: 1 }}
                      label={preset.name}
                      checked={presets[i].selected}
                      onChange={(e) => {
                        const checked = e.currentTarget.checked;
                        setPresets((prev) => prev.map((p, j) => (j === i ? { ...p, selected: checked } : p)));
                      }}
                    />
                    <NumberInput
                      w={90}
                      size="xs"
                      suffix=" min"
                      min={5}
                      max={480}
                      disabled={!presets[i].selected}
                      value={presets[i].duration_min}
                      onChange={(v) => setPresets((prev) => prev.map((p, j) => (j === i ? { ...p, duration_min: v === '' ? '' : Number(v) } : p)))}
                    />
                    <NumberInput
                      w={90}
                      size="xs"
                      suffix=" zł"
                      min={0}
                      disabled={!presets[i].selected}
                      value={presets[i].price}
                      onChange={(v) => setPresets((prev) => prev.map((p, j) => (j === i ? { ...p, price: v === '' ? '' : Number(v) } : p)))}
                    />
                  </Group>
                ))}
                {staff.length === 0 && (
                  <TextInput
                    label="Kto wykonuje zabiegi?"
                    description="Imię widoczne w rezerwacjach, np. Twoje. Kolejne osoby dodasz w zakładce Pracownicy."
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.currentTarget.value)}
                  />
                )}
                <Group justify="space-between">
                  <Button variant="default" onClick={() => setActive(STEP_SALON)} disabled={saving}>
                    Wstecz
                  </Button>
                  <Button onClick={saveServices} loading={saving} disabled={!canSaveServices}>
                    Dalej
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stepper.Step>

          <Stepper.Step label="Grafik">
            <Card withBorder mt="md">
              <Stack>
                <Text size="sm" c="dimmed">
                  Kiedy pracujesz? Na tej podstawie system sam tworzy wolne terminy na kolejne tygodnie. Wyjątki (urlop) dodasz w zakładce Grafik.
                </Text>
                <Chip.Group multiple value={days} onChange={setDays}>
                  <Group gap="xs">
                    {DAY_OPTIONS.map((d) => (
                      <Chip key={d.value} value={d.value}>
                        {d.label}
                      </Chip>
                    ))}
                  </Group>
                </Chip.Group>
                <Group grow>
                  <TextInput label="Od" type="time" value={startTime} onChange={(e) => setStartTime(e.currentTarget.value)} />
                  <TextInput label="Do" type="time" value={endTime} onChange={(e) => setEndTime(e.currentTarget.value)} />
                </Group>
                {startTime >= endTime && (
                  <Text size="xs" c="red">
                    Godzina zakończenia musi być późniejsza niż rozpoczęcia.
                  </Text>
                )}
                <Group justify="flex-end">
                  <Button onClick={saveSchedule} loading={saving} disabled={!canSaveSchedule}>
                    Dalej
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stepper.Step>

          <Stepper.Step label="Facebook">
            <Card withBorder mt="md">
              <Stack>
                {tenant?.fb_connected ? (
                  <Alert color="green" icon={<IconCheck size={16} />}>
                    Strona Facebook jest połączona. Klientki mogą pisać do bota w Messengerze.
                  </Alert>
                ) : (
                  <Alert color="yellow" icon={<IconAlertCircle size={16} />}>
                    Strona Facebook nie jest jeszcze połączona. Bez tego klientki nie zarezerwują wizyty w Messengerze. Połączysz ją w{' '}
                    <Anchor href="/settings" inherit>
                      Ustawieniach
                    </Anchor>{' '}
                    (po wyjściu z kreatora możesz tam wrócić w dowolnej chwili).
                  </Alert>
                )}
                <Group justify="flex-end">
                  <Button onClick={() => setActive(STEP_DONE)}>Dalej</Button>
                </Group>
              </Stack>
            </Card>
          </Stepper.Step>

          <Stepper.Completed>
            <Card withBorder mt="md">
              <Stack>
                <Title order={3}>Gotowe! 🎉</Title>
                <Text size="sm">
                  Salon jest skonfigurowany. Terminy pojawią się w zakładce Terminy, a wizyty w Wizytach.
                  {!tenant?.fb_connected && ' Pamiętaj o połączeniu strony Facebook w Ustawieniach.'}
                </Text>
                <Group justify="flex-end">
                  <Button onClick={() => finish('completed', '/dashboard')} loading={saving}>
                    Przejdź do panelu
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stepper.Completed>
        </Stepper>
      </Stack>
    </Container>
  );
}
