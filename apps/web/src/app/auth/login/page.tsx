'use client';

// =============================================================================
// Login Page
// =============================================================================

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconCheck } from '@tabler/icons-react';
import { createClient } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';
import { apiClient } from '@/lib/api';

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const { setUser, setTenant } = useAppStore();

  // Handle URL params for verification status
  useEffect(() => {
    const errorParam = searchParams.get('error');
    const verifiedParam = searchParams.get('verified');

    if (errorParam === 'verification_failed') {
      setError('Weryfikacja email nie powiodła się. Spróbuj ponownie.');
    }
    if (verifiedParam === 'true') {
      setSuccess('Email został zweryfikowany! Możesz się teraz zalogować.');
    }
  }, [searchParams]);

  const form = useForm({
    initialValues: {
      email: '',
      password: '',
    },
    validate: {
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Nieprawidłowy email'),
      password: (value) => (value.length >= 1 ? null : 'Hasło jest wymagane'),
    },
  });

  const handleSubmit = async (values: typeof form.values) => {
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (authError) {
        if (authError.code === 'email_not_confirmed') {
          throw new Error(
            'Potwierdź adres email. Kliknij link w wiadomości wysłanej po rejestracji.'
          );
        }
        throw new Error(authError.message);
      }

      if (data.user) {
        // Get tenant info
        const { tenant } = await apiClient.getTenant();

        setUser({
          id: data.user.id,
          email: data.user.email!,
        });
        setTenant({
          id: tenant.id,
          name: tenant.name,
          fb_connected: tenant.fb_connected,
        });

        router.push('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd logowania');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Center mih="100vh" bg="gray.0" style={{ backgroundColor: 'var(--mantine-color-gray-0)' }}>
      <Container size={420} w="100%">
        <Stack align="center" mb="xl">
          <Text size="3rem">🤖</Text>
          <Title order={1} ta="center" c="slotbotGreen.6">
            SlotBot
          </Title>
          <Text c="dimmed" size="sm" ta="center">
            Panel administracyjny salonu
          </Text>
        </Stack>

        <Paper withBorder shadow="md" p={30} radius="md">
          <form onSubmit={form.onSubmit(handleSubmit)}>
            <Stack>
              {success && (
                <Alert
                  icon={<IconCheck size={16} />}
                  color="green"
                  title="Sukces"
                >
                  {success}
                </Alert>
              )}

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
                label="Email"
                placeholder="twoj@email.pl"
                required
                {...form.getInputProps('email')}
              />

              <PasswordInput
                label="Hasło"
                placeholder="Twoje hasło"
                required
                {...form.getInputProps('password')}
              />

              <Button
                type="submit"
                fullWidth
                loading={loading}
                color="slotbotGreen"
              >
                Zaloguj się
              </Button>
            </Stack>
          </form>

          <Group justify="space-between" mt="lg">
            <Anchor
              component="button"
              size="sm"
              c="dimmed"
              onClick={() => router.push('/auth/forgot-password')}
            >
              Zapomniałeś hasła?
            </Anchor>
            <Anchor
              component="button"
              size="sm"
              onClick={() => router.push('/auth/register')}
            >
              Zarejestruj się
            </Anchor>
          </Group>
        </Paper>
      </Container>
    </Center>
  );
}
