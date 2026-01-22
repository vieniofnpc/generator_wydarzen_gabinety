'use client';

// =============================================================================
// Mobile Bottom Navigation
// Used on mobile devices for quick access to main sections
// =============================================================================

import { useRouter, usePathname } from 'next/navigation';
import { Group, UnstyledButton, Stack, Text, Box } from '@mantine/core';
import {
  IconHome,
  IconCalendar,
  IconScissors,
  IconSettings,
} from '@tabler/icons-react';

const navItems = [
  { label: 'Dziś', href: '/dashboard', icon: IconHome },
  { label: 'Kalendarz', href: '/dashboard/calendar', icon: IconCalendar },
  { label: 'Zabiegi', href: '/services', icon: IconScissors },
  { label: 'Ustawienia', href: '/settings', icon: IconSettings },
];

export function MobileNav() {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Box
      hiddenFrom="sm"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        borderTop: '1px solid var(--mantine-color-default-border)',
        backgroundColor: 'var(--mantine-color-body)',
        zIndex: 100,
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <Group grow gap={0} p="xs">
        {navItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
          return (
            <UnstyledButton
              key={item.href}
              onClick={() => router.push(item.href)}
              style={{ padding: '8px 4px' }}
            >
              <Stack align="center" gap={4}>
                <item.icon
                  size={24}
                  color={isActive ? 'var(--mantine-color-slotbotGreen-6)' : 'var(--mantine-color-dimmed)'}
                />
                <Text
                  size="xs"
                  c={isActive ? 'slotbotGreen.6' : 'dimmed'}
                  fw={isActive ? 600 : 400}
                >
                  {item.label}
                </Text>
              </Stack>
            </UnstyledButton>
          );
        })}
      </Group>
    </Box>
  );
}
