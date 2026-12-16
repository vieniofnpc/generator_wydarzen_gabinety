'use client';

// =============================================================================
// Customer profile: tags, notes, visit counters and history.
// Visible to the salon only; the customer never sees any of it.
// =============================================================================

import { useState } from 'react';
import {
  Stack,
  Group,
  Text,
  Title,
  Badge,
  Button,
  Textarea,
  Autocomplete,
  ActionIcon,
  Card,
  Skeleton,
  Alert,
  Divider,
  SimpleGrid,
  CloseButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { IconAlertCircle, IconTrash, IconPhone } from '@tabler/icons-react';
import dayjs from 'dayjs';
import 'dayjs/locale/pl';
import { apiClient } from '@/lib/api';

dayjs.locale('pl');

const STATUS: Record<string, { label: string; color: string }> = {
  CONFIRMED: { label: 'Potwierdzona', color: 'blue' },
  COMPLETED: { label: 'Odbyta', color: 'green' },
  NO_SHOW: { label: 'Nie przyszła', color: 'orange' },
  CANCELLED: { label: 'Odwołana', color: 'gray' },
};

interface CustomerProfileProps {
  customerId: string;
  /** Called after the customer was deleted */
  onDeleted?: () => void;
}

function Counter({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <Card withBorder padding="xs" ta="center">
      <Text fw={700} size="xl" c={value > 0 ? color : 'dimmed'}>
        {value}
      </Text>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
    </Card>
  );
}

export function CustomerProfile({ customerId, onDeleted }: CustomerProfileProps) {
  const queryClient = useQueryClient();
  const [noteText, setNoteText] = useState('');
  const [tagText, setTagText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['customer', customerId],
    queryFn: () => apiClient.getCustomerProfile(customerId),
  });

  const { data: suggestionsData } = useQuery({
    queryKey: ['customers', 'tag-suggestions'],
    queryFn: () => apiClient.getCustomerTagSuggestions(),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
  };

  const onError = (err: unknown) =>
    notifications.show({
      title: 'Błąd',
      message: err instanceof Error ? err.message : 'Nie udało się zapisać zmiany',
      color: 'red',
    });

  const addNote = useMutation({
    mutationFn: (body: string) => apiClient.addCustomerNote(customerId, body),
    onSuccess: () => {
      setNoteText('');
      refresh();
    },
    onError,
  });

  const deleteNote = useMutation({
    mutationFn: (noteId: string) => apiClient.deleteCustomerNote(customerId, noteId),
    onSuccess: refresh,
    onError,
  });

  const addTag = useMutation({
    mutationFn: (name: string) => apiClient.addCustomerTag(customerId, name),
    onSuccess: () => {
      setTagText('');
      refresh();
    },
    onError,
  });

  const removeTag = useMutation({
    mutationFn: (tagId: string) => apiClient.removeCustomerTag(customerId, tagId),
    onSuccess: refresh,
    onError,
  });

  const noShow = useMutation({
    mutationFn: ({ id, revert }: { id: string; revert: boolean }) =>
      revert ? apiClient.revertBookingNoShow(id) : apiClient.markBookingNoShow(id),
    onSuccess: () => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError,
  });

  const deleteCustomer = useMutation({
    mutationFn: () => apiClient.deleteCustomer(customerId),
    onSuccess: () => {
      notifications.show({ message: 'Profil klientki został usunięty', color: 'green' });
      queryClient.removeQueries({ queryKey: ['customer', customerId] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onDeleted?.();
    },
    onError,
  });

  if (isLoading) {
    return (
      <Stack>
        <Skeleton height={28} width="50%" />
        <Skeleton height={60} />
        <Skeleton height={120} />
      </Stack>
    );
  }

  if (error || !data) {
    return (
      <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd">
        Nie udało się załadować profilu klientki
      </Alert>
    );
  }

  const { customer, notes, tags, stats, bookings } = data;
  const usedTags = new Set(tags.map((t: any) => t.name.toLowerCase()));
  const suggestions = (suggestionsData?.tags ?? []).filter((t) => !usedTags.has(t.toLowerCase()));
  const submitTag = () => {
    if (tagText.trim() && !addTag.isPending) addTag.mutate(tagText);
  };

  return (
    <Stack gap="md">
      <div>
        <Title order={3}>{customer.first_name}</Title>
        {customer.phone && (
          <Group gap={4} c="dimmed">
            <IconPhone size={14} />
            <Text size="sm">{customer.phone}</Text>
          </Group>
        )}
        <Text size="xs" c="dimmed">
          W bazie od {dayjs(customer.created_at).format('DD.MM.YYYY')}
        </Text>
      </div>

      <SimpleGrid cols={4} spacing="xs">
        <Counter label="Odbyte" value={stats.completed} color="green" />
        <Counter label="Nie przyszła" value={stats.no_shows} color="orange" />
        <Counter label="Odwołane" value={stats.cancelled} />
        <Counter label="Nadchodzące" value={stats.upcoming} color="blue" />
      </SimpleGrid>

      <div>
        <Text fw={600} size="sm" mb={6}>
          Tagi
        </Text>
        <Group gap={6} mb="xs">
          {tags.length === 0 && (
            <Text size="sm" c="dimmed">
              Brak tagów
            </Text>
          )}
          {tags.map((tag: any) => (
            <Badge
              key={tag.id}
              variant="light"
              size="lg"
              rightSection={
                <CloseButton
                  size="xs"
                  aria-label={`Usuń tag ${tag.name}`}
                  onClick={() => removeTag.mutate(tag.id)}
                />
              }
            >
              {tag.name}
            </Badge>
          ))}
        </Group>
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Autocomplete
            style={{ flex: 1 }}
            placeholder="Np. VIP, alergia (Enter dodaje)"
            maxLength={30}
            data={suggestions}
            value={tagText}
            onChange={setTagText}
            onOptionSubmit={(value) => addTag.mutate(value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitTag();
              }
            }}
          />
          <Button variant="light" onClick={submitTag} loading={addTag.isPending} disabled={!tagText.trim()}>
            Dodaj
          </Button>
        </Group>
      </div>

      <Divider />

      <div>
        <Text fw={600} size="sm" mb={6}>
          Notatki
        </Text>
        <Textarea
          placeholder="Np. alergia na lateks, woli popołudnia"
          autosize
          minRows={2}
          maxRows={6}
          maxLength={2000}
          value={noteText}
          onChange={(e) => setNoteText(e.currentTarget.value)}
        />
        <Group justify="flex-end" mt="xs">
          <Button
            onClick={() => addNote.mutate(noteText)}
            loading={addNote.isPending}
            disabled={!noteText.trim()}
          >
            Dodaj notatkę
          </Button>
        </Group>
        <Stack gap="xs" mt="xs">
          {notes.length === 0 && (
            <Text size="sm" c="dimmed">
              Brak notatek
            </Text>
          )}
          {notes.map((note: any) => (
            <Card key={note.id} withBorder padding="xs">
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <div style={{ minWidth: 0 }}>
                  <Text size="xs" c="dimmed">
                    {dayjs(note.created_at).format('DD.MM.YYYY HH:mm')}
                  </Text>
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {note.body}
                  </Text>
                </div>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label="Usuń notatkę"
                  onClick={() => deleteNote.mutate(note.id)}
                  loading={deleteNote.isPending && deleteNote.variables === note.id}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            </Card>
          ))}
        </Stack>
      </div>

      <Divider />

      <div>
        <Text fw={600} size="sm" mb={6}>
          Historia wizyt
        </Text>
        <Stack gap="xs">
          {bookings.length === 0 && (
            <Text size="sm" c="dimmed">
              Brak wizyt
            </Text>
          )}
          {bookings.map((b: any) => {
            const status = STATUS[b.status] ?? { label: b.status, color: 'gray' };
            const started = dayjs(b.slot.start_time).isBefore(dayjs());
            const canMark = started && (b.status === 'CONFIRMED' || b.status === 'COMPLETED');
            const pending = noShow.isPending && noShow.variables?.id === b.id;
            return (
              <Card key={b.id} withBorder padding="xs">
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <div style={{ minWidth: 0 }}>
                    <Text size="sm" fw={500}>
                      {dayjs(b.slot.start_time).format('DD.MM.YYYY HH:mm')} · {b.slot.service?.name ?? '—'}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {b.slot.staff?.name ?? 'Bez przypisania'}
                    </Text>
                  </div>
                  <Group gap="xs" wrap="nowrap">
                    <Badge color={status.color} variant="light">
                      {status.label}
                    </Badge>
                    {canMark && (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="orange"
                        loading={pending}
                        onClick={() => noShow.mutate({ id: b.id, revert: false })}
                      >
                        Nie przyszła
                      </Button>
                    )}
                    {b.status === 'NO_SHOW' && (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        loading={pending}
                        onClick={() => noShow.mutate({ id: b.id, revert: true })}
                      >
                        Cofnij
                      </Button>
                    )}
                  </Group>
                </Group>
              </Card>
            );
          })}
        </Stack>
      </div>

      <Divider />

      {!confirmDelete ? (
        <Button variant="subtle" color="red" onClick={() => setConfirmDelete(true)}>
          Usuń profil klientki
        </Button>
      ) : (
        <Alert color="red" title="Usunąć profil?">
          <Text size="sm" mb="xs">
            Zostaną usunięte notatki, tagi i historia wizyt. Nadchodzące wizyty zostaną odwołane, a
            terminy zwolnione. Klientka nie dostanie o tym wiadomości.
          </Text>
          <Group gap="xs">
            <Button color="red" loading={deleteCustomer.isPending} onClick={() => deleteCustomer.mutate()}>
              Usuń na stałe
            </Button>
            <Button variant="subtle" onClick={() => setConfirmDelete(false)}>
              Anuluj
            </Button>
          </Group>
        </Alert>
      )}
    </Stack>
  );
}
