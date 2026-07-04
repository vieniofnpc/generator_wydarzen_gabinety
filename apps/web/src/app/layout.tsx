'use client';

// =============================================================================
// Root Layout
// =============================================================================

import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/dates/styles.css';

import { MantineProvider, ColorSchemeScript } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Inter } from 'next/font/google';
import { theme } from '@/lib/theme';
import { useAppStore } from '@/lib/store';

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            retry: 1,
          },
        },
      })
  );

  const colorScheme = useAppStore((state) => state.colorScheme);

  return (
    <html lang="pl" className={inter.variable} suppressHydrationWarning>
      <head>
        <title>SlotBot — Automatyczne rezerwacje przez Messenger dla salonów i gabinetów</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta
          name="description"
          content="SlotBot automatycznie umawia wizyty przez Facebook Messenger — mniej telefonów, zero przegapionych rezerwacji. Wypróbuj za darmo."
        />
        <ColorSchemeScript defaultColorScheme={colorScheme} />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <MantineProvider theme={theme} defaultColorScheme={colorScheme}>
            <Notifications position="top-right" />
            {children}
          </MantineProvider>
        </QueryClientProvider>
      </body>
    </html>
  );
}
