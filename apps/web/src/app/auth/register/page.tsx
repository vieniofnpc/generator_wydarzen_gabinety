'use client';

// =============================================================================
// Register Page
// =============================================================================

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Container,
  Paper,
  Title,
  Text,
  TextInput,
  PasswordInput,
  Button,
  Group,
  Anchor,
  Stack,
  Alert,
  Center,
  Checkbox,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconCheck } from '@tabler/icons-react';
import { apiClient } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const form = useForm({
    initialValues: {
      email: '',
      password: '',
      confirmPassword: '',
      salonName: '',
      acceptTerms: false,
    },
    validate: {
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Nieprawidłowy email'),
      password: (value) =>
        value.length >= 8 ? null : 'Hasło musi mieć minimum 8 znaków',
      confirmPassword: (value, values) =>
        value === values.password ? null : 'Hasła nie są identyczne',
      salonName: (value) =>
        value.length >= 2 ? null : 'Nazwa salonu jest wymagana',
      acceptTerms: (value) =>
        value ? null : 'Musisz zaakceptować Regulamin i Politykę Prywatności',
    },
  });

  const handleSubmit = async (values: typeof form.values) => {
    setLoading(true);
    setError(null);

    try {
      await apiClient.register(values.email, values.password, values.salonName, values.acceptTerms);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd rejestracji');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <Center mih="100vh" bg="gray.0">
        <Container size={420} w="100%">
          <Paper withBorder shadow="md" p={30} radius="md">
            <Stack align="center">
              <IconCheck size={48} color="var(--mantine-color-slotbotGreen-6)" />
              <Title order={2} ta="center">
                Rejestracja zakończona!
              </Title>
              <Text c="dimmed" ta="center">
                Sprawdź swoją skrzynkę email i kliknij link weryfikacyjny, aby aktywować konto.
              </Text>
              <Button
                fullWidth
                color="slotbotGreen"
                onClick={() => router.push('/auth/login')}
              >
                Przejdź do logowania
              </Button>
            </Stack>
          </Paper>
        </Container>
      </Center>
    );
  }

  return (
    <Center mih="100vh" bg="gray.0">
      <Container size={420} w="100%">
        <Stack align="center" mb="xl">
          <Text size="3rem">🤖</Text>
          <Title order={1} ta="center" c="slotbotGreen.6">
            SlotBot
          </Title>
          <Text c="dimmed" size="sm" ta="center">
            Zarejestruj swój salon
          </Text>
        </Stack>

        <Paper withBorder shadow="md" p={30} radius="md">
          <form onSubmit={form.onSubmit(handleSubmit)}>
            <Stack>
              {error && (
                <Alert
                  icon={<IconAlertCircle size={16} />}
                  color="red"
                  title="Błąd"
                >
                  {error}
                </Alert>
              )}

              <TextInput
                label="Nazwa salonu"
                placeholder="Np. Studio Urody Anna"
                required
                {...form.getInputProps('salonName')}
              />

              <TextInput
                label="Email"
                placeholder="twoj@email.pl"
                required
                {...form.getInputProps('email')}
              />

              <PasswordInput
                label="Hasło"
                placeholder="Minimum 8 znaków"
                required
                {...form.getInputProps('password')}
              />

              <PasswordInput
                label="Powtórz hasło"
                placeholder="Powtórz hasło"
                required
                {...form.getInputProps('confirmPassword')}
              />

              <Checkbox
                label={
                  <Text size="sm">
                    Akceptuję{' '}
                    <Anchor component={Link} href="/regulamin" target="_blank">
                      Regulamin
                    </Anchor>{' '}
                    oraz{' '}
                    <Anchor component={Link} href="/polityka-prywatnosci" target="_blank">
                      Politykę Prywatności
                    </Anchor>
                  </Text>
                }
                {...form.getInputProps('acceptTerms', { type: 'checkbox' })}
              />

              <Button
                type="submit"
                fullWidth
                loading={loading}
                color="slotbotGreen"
              >
                Zarejestruj się
              </Button>
            </Stack>
          </form>

          <Group justify="center" mt="lg">
            <Text size="sm" c="dimmed">
              Masz już konto?{' '}
              <Anchor
                component="button"
                onClick={() => router.push('/auth/login')}
              >
                Zaloguj się
              </Anchor>
            </Text>
          </Group>
        </Paper>
      </Container>
    </Center>
  );
}
