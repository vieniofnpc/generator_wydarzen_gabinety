'use client';

// =============================================================================
// Auth Callback Page (Client-Side)
// =============================================================================
// This page handles email verification callbacks from Supabase.
// Supabase passes tokens in the URL hash fragment (#access_token=...),
// which is only accessible client-side (not sent to server).

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Center, Loader, Stack, Text, Alert } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { createClient } from '@/lib/supabase';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleCallback = async () => {
      const supabase = createClient();

      // Get the hash fragment from the URL
      const hashFragment = window.location.hash;
      console.log('[Auth Callback] Hash fragment:', hashFragment);

      if (!hashFragment) {
        console.log('[Auth Callback] No hash fragment found');
        setError('Brak danych weryfikacyjnych w URL');
        return;
      }

      // Parse hash fragment (remove leading #)
      const params = new URLSearchParams(hashFragment.substring(1));
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const type = params.get('type');
      const errorParam = params.get('error');
      const errorDescription = params.get('error_description');

      console.log('[Auth Callback] Parsed params:', {
        hasAccessToken: !!accessToken,
        hasRefreshToken: !!refreshToken,
        type,
        error: errorParam
      });

      // Check for error in URL
      if (errorParam) {
        console.error('[Auth Callback] Error from Supabase:', errorParam, errorDescription);
        setError(errorDescription || errorParam);
        return;
      }

      // If we have tokens, set the session
      if (accessToken && refreshToken) {
        console.log('[Auth Callback] Setting session with tokens...');
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (sessionError) {
          console.error('[Auth Callback] Session error:', sessionError.message);
          setError(sessionError.message);
          return;
        }

        console.log('[Auth Callback] Session set successfully!');

        // Redirect based on type
        if (type === 'signup' || type === 'email') {
          // Email verification - go to login with success message
          router.replace('/auth/login?verified=true');
        } else {
          // Other types (recovery, etc.) - go to dashboard
          router.replace('/dashboard');
        }
        return;
      }

      // No tokens found
      console.log('[Auth Callback] No tokens found in hash');
      setError('Nieprawidłowy link weryfikacyjny');
    };

    handleCallback();
  }, [router]);

  if (error) {
    return (
      <Center mih="100vh">
        <Stack align="center" gap="md">
          <Alert icon={<IconAlertCircle size={16} />} color="red" title="Błąd weryfikacji">
            {error}
          </Alert>
          <Text
            size="sm"
            c="blue"
            style={{ cursor: 'pointer' }}
            onClick={() => router.push('/auth/login')}
          >
            Wróć do logowania
          </Text>
        </Stack>
      </Center>
    );
  }

  return (
    <Center mih="100vh">
      <Stack align="center" gap="md">
        <Loader color="slotbotGreen" size="lg" />
        <Text c="dimmed">Weryfikacja email...</Text>
      </Stack>
    </Center>
  );
}
