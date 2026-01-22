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
import { theme } from '@/lib/theme';
import { useAppStore } from '@/lib/store';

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
    <html lang="pl" suppressHydrationWarning>
      <head>
        <title>SlotBot - Panel Administracyjny</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="description" content="SlotBot - automatyzacja rezerwacji przez Messenger" />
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
