'use client';

import { Box, Group, Paper, Stack, Text } from '@mantine/core';

const MESSAGES = [
  { from: 'client', text: 'Cześć, czy jest wolny termin na jutro?' },
  { from: 'bot', text: 'Mam wolne 10:00, 13:00 i 16:00 — który pasuje?' },
  { from: 'client', text: '13:00 poproszę' },
  { from: 'bot', text: 'Zarezerwowano! Do zobaczenia 👋' },
];

interface ChatMockupProps {
  compact?: boolean;
}

export function ChatMockup({ compact = false }: ChatMockupProps) {
  return (
    <Paper
      withBorder
      radius="lg"
      shadow="md"
      p="xs"
      style={{ maxWidth: compact ? 240 : 300, margin: '0 auto' }}
    >
      <Group gap="xs" px="xs" py={6} style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
        <Box
          w={24}
          h={24}
          style={{
            borderRadius: '50%',
            background: 'var(--mantine-color-slotbotGreen-5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text size="10px" c="white" fw={700}>
            SA
          </Text>
        </Box>
        <Stack gap={0}>
          <Text size="xs" fw={600}>
            Salon Anna
          </Text>
          <Group gap={4}>
            <Box w={6} h={6} style={{ borderRadius: '50%', background: 'var(--mantine-color-slotbotGreen-5)' }} />
            <Text size="9px" c="dimmed">
              online
            </Text>
          </Group>
        </Stack>
      </Group>

      <Stack gap={6} p="xs">
        {MESSAGES.map((msg, i) => (
          <Group key={i} justify={msg.from === 'bot' ? 'flex-end' : 'flex-start'}>
            <Paper
              p={6}
              radius="md"
              style={{
                maxWidth: '80%',
                background:
                  msg.from === 'bot' ? 'var(--mantine-color-slotbotGreen-1)' : 'var(--mantine-color-gray-1)',
              }}
            >
              <Text size={compact ? '9px' : '11px'} lh={1.3}>
                {msg.text}
              </Text>
            </Paper>
          </Group>
        ))}
      </Stack>
    </Paper>
  );
}
