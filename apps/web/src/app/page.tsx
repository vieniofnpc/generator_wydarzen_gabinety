'use client';

// =============================================================================
// Home Page - Marketing landing page, redirects logged-in visitors to dashboard
// =============================================================================

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase';
import { LandingPage } from '@/components/marketing/LandingPage';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();

      if (session) {
        router.replace('/dashboard');
      }
    };

    checkAuth();
  }, [router]);

  return <LandingPage />;
}
