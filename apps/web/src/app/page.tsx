'use client';

// =============================================================================
// Home Page - Redirect to dashboard or login
// =============================================================================

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Center, Loader } from '@mantine/core';
import { createClient } from '@/lib/supabase';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      if (session) {
        router.replace('/dashboard');
      } else {
        router.replace('/auth/login');
      }
    };

    checkAuth();
  }, [router]);

  return (
    <Center h="100vh">
      <Loader color="slotbotGreen" size="lg" />
    </Center>
  );
}
