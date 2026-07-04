'use client';

import { Box, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import {
  IconCalendar,
  IconChartBar,
  IconScissors,
  IconUsers,
} from '@tabler/icons-react';

const DAYS = [
  { label: 'Pon', slots: ['9:00 Manicure', '11:30 Strzyżenie'] },
  { label: 'Wt', slots: ['10:00 Pedicure'] },
  { label: 'Śr', slots: ['9:30 Farbowanie', '13:00 Strzyżenie', '16:00 Manicure'] },
  { label: 'Czw', slots: ['12:00 Masaż'] },
  { label: 'Pt', slots: ['9:00 Manicure', '10:30 Pedicure', '15:00 Strzyżenie'] },
];

const SIDEBAR_ICONS = [IconCalendar, IconScissors, IconUsers, IconChartBar];

interface AdminPanelMockupProps {
  compact?: boolean;
}

export function AdminPanelMockup({ compact = false }: AdminPanelMockupProps) {
  return (
    <Paper withBorder radius="md" shadow="md" style={{ overflow: 'hidden' }}>
      <Group
        gap="xs"
        px="sm"
        py={6}
        style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}
      >
        <Group gap={4}>
          <Box w={8} h={8} style={{ borderRadius: '50%', background: 'var(--mantine-color-red-4)' }} />
          <Box w={8} h={8} style={{ borderRadius: '50%', background: 'var(--mantine-color-yellow-4)' }} />
          <Box w={8} h={8} style={{ borderRadius: '50%', background: 'var(--mantine-color-slotbotGreen-5)' }} />
        </Group>
        <Text size="xs" c="dimmed" ml="auto" mr="auto">
          app.slotbot.pl/dashboard
        </Text>
      </Group>

      <Group gap={0} align="stretch">
        {!compact && (
          <Stack
            gap="xs"
            w={48}
            py="sm"
            align="center"
            style={{ borderRight: '1px solid var(--mantine-color-gray-3)' }}
          >
            {SIDEBAR_ICONS.map((Icon, i) => (
              <Box
                key={i}
                w={28}
                h={28}
                style={{
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: i === 0 ? 'var(--mantine-color-slotbotGreen-1)' : 'transparent',
                }}
              >
                <Icon
                  size={16}
                  color={i === 0 ? 'var(--mantine-color-slotbotGreen-7)' : 'var(--mantine-color-gray-5)'}
                />
              </Box>
            ))}
          </Stack>
        )}

        <Box p="sm" style={{ flex: 1 }}>
          <SimpleGrid cols={5} spacing={6}>
            {DAYS.map((day) => (
              <Stack key={day.label} gap={4}>
                <Text size="xs" fw={600} c="dimmed" ta="center">
                  {day.label}
                </Text>
                {day.slots.map((slot, i) => (
                  <Paper
                    key={i}
                    p={4}
                    radius="sm"
                    style={{ background: 'var(--mantine-color-slotbotGreen-0)' }}
                  >
                    <Text size={compact ? '8px' : '10px'} c="slotbotGreen.8" fw={500} lh={1.2}>
                      {slot}
                    </Text>
                  </Paper>
                ))}
              </Stack>
            ))}
          </SimpleGrid>
        </Box>
      </Group>
    </Paper>
  );
}
