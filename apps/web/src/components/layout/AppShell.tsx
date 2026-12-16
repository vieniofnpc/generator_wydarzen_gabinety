'use client';

// =============================================================================
// App Shell - Main layout with sidebar navigation
// =============================================================================

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  AppShell,
  Burger,
  Group,
  NavLink,
  Text,
  ActionIcon,
  useMantineColorScheme,
  Avatar,
  Menu,
  Divider,
  Box,
  Stack,
} from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import {
  IconAddressBook,
  IconBellRinging,
  IconHome,
  IconCalendar,
  IconScissors,
  IconClock,
  IconSettings,
  IconSun,
  IconMoon,
  IconLogout,
  IconBrandFacebook,
  IconUsers,
  IconRepeat,
} from '@tabler/icons-react';
import { createClient } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';

interface NavItem {
  label: string;
  href: string;
  icon: typeof IconHome;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: IconHome },
  { label: 'Kalendarz', href: '/dashboard/calendar', icon: IconCalendar },
  { label: 'Wizyty', href: '/bookings', icon: IconClock },
  { label: 'Zabiegi', href: '/services', icon: IconScissors },
  { label: 'Pracownicy', href: '/staff', icon: IconUsers },
  { label: 'Terminy', href: '/slots', icon: IconCalendar },
  { label: 'Grafik', href: '/schedule-templates', icon: IconRepeat },
  { label: 'Klientki', href: '/customers', icon: IconAddressBook },
  { label: 'Lista oczekujących', href: '/waitlist', icon: IconBellRinging },
  { label: 'Ustawienia', href: '/settings', icon: IconSettings },
];

interface AppShellLayoutProps {
  children: React.ReactNode;
}

export function AppShellLayout({ children }: AppShellLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [opened, { toggle, close }] = useDisclosure();
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const isMobile = useMediaQuery('(max-width: 768px)');
  const { user, tenant, clearSession } = useAppStore();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    clearSession();
    router.push('/auth/login');
  };

  // Close sidebar on navigation (mobile)
  useEffect(() => {
    if (isMobile) {
      close();
    }
  }, [pathname, isMobile, close]);

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{
        width: 260,
        breakpoint: 'sm',
        collapsed: { mobile: !opened },
      }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
            />
            <Text
              size="xl"
              fw={700}
              c="slotbotGreen.6"
              style={{ cursor: 'pointer' }}
              onClick={() => router.push('/dashboard')}
            >
              🤖 SlotBot
            </Text>
          </Group>

          <Group>
            <ActionIcon
              variant="subtle"
              size="lg"
              onClick={() => toggleColorScheme()}
              aria-label="Toggle color scheme"
            >
              {colorScheme === 'dark' ? (
                <IconSun size={20} />
              ) : (
                <IconMoon size={20} />
              )}
            </ActionIcon>

            <Menu shadow="md" width={200}>
              <Menu.Target>
                <Avatar
                  radius="xl"
                  size="md"
                  color="slotbotGreen"
                  style={{ cursor: 'pointer' }}
                >
                  {tenant?.name?.[0]?.toUpperCase() || 'S'}
                </Avatar>
              </Menu.Target>

              <Menu.Dropdown>
                <Menu.Label>{tenant?.name || 'Salon'}</Menu.Label>
                <Menu.Item
                  leftSection={<IconSettings size={14} />}
                  onClick={() => router.push('/settings')}
                >
                  Ustawienia
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  color="red"
                  leftSection={<IconLogout size={14} />}
                  onClick={handleLogout}
                >
                  Wyloguj się
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="md">
        <AppShell.Section grow>
          <Stack gap="xs">
            {navItems.map((item) => (
              <NavLink
                key={item.href}
                label={item.label}
                leftSection={<item.icon size={20} />}
                active={pathname === item.href || pathname.startsWith(item.href + '/')}
                onClick={() => router.push(item.href)}
                variant="light"
                style={{ borderRadius: 'var(--mantine-radius-md)' }}
              />
            ))}
          </Stack>
        </AppShell.Section>

        <AppShell.Section>
          <Divider my="sm" />
          <Box p="xs">
            {tenant?.fb_connected ? (
              <Group gap="xs">
                <IconBrandFacebook size={16} color="var(--mantine-color-blue-6)" />
                <Text size="xs" c="dimmed">
                  Facebook połączony
                </Text>
              </Group>
            ) : (
              <Text size="xs" c="dimmed">
                ⚠️ Facebook niepołączony
              </Text>
            )}
          </Box>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  );
}
