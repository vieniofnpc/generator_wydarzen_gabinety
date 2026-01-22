'use client';

// =============================================================================
// Dashboard Layout - Protected with auth check
// =============================================================================

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Center, Loader } from '@mantine/core';
import { createClient } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';
import { apiClient } from '@/lib/api';
import { AppShellLayout } from '@/components/layout/AppShell';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const { setUser, setTenant } = useAppStore();

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        router.replace('/auth/login');
        return;
      }

      try {
        const { tenant } = await apiClient.getTenant();

        setUser({
          id: session.user.id,
          email: session.user.email!,
        });
        setTenant({
          id: tenant.id,
          name: tenant.name,
          fb_connected: tenant.fb_connected,
        });
      } catch (error) {
        console.error('Failed to load tenant:', error);
        router.replace('/auth/login');
        return;
      }

      setLoading(false);
    };

    checkAuth();
  }, [router, setUser, setTenant]);

  if (loading) {
    return (
      <Center h="100vh">
        <Loader color="slotbotGreen" size="lg" />
      </Center>
    );
  }

  return <AppShellLayout>{children}</AppShellLayout>;
}
