'use client';

import Link from 'next/link';
import { ActionIcon, Container, Divider, Group, Stack, Text } from '@mantine/core';
import { IconBrandFacebook, IconBrandInstagram, IconMail } from '@tabler/icons-react';

export function Footer() {
  return (
    <Container size="lg" py="xl">
      <Divider mb="xl" />
      <Stack gap="md">
        <Group justify="space-between" wrap="wrap">
          <Text fw={700} c="slotbotGreen.6">
            🤖 SlotBot
          </Text>
          <Group gap="xs">
            <ActionIcon component="a" href="mailto:kontakt@slotbot.pl" variant="subtle" color="gray">
              <IconMail size={18} />
            </ActionIcon>
            {/* Placeholder — do podmiany na docelowe linki social media */}
            <ActionIcon component="a" href="#" variant="subtle" color="gray">
              <IconBrandFacebook size={18} />
            </ActionIcon>
            <ActionIcon component="a" href="#" variant="subtle" color="gray">
              <IconBrandInstagram size={18} />
            </ActionIcon>
          </Group>
        </Group>
        <Group justify="space-between" wrap="wrap">
          <Text size="sm" c="dimmed">
            © 2026 SlotBot. Wszystkie prawa zastrzeżone.
          </Text>
          <Group gap="lg">
            <Text component={Link} href="/regulamin" size="sm" c="dimmed">
              Regulamin
            </Text>
            {/* Placeholder — polityka prywatności jeszcze nie istnieje */}
            <Text component="a" href="#" size="sm" c="dimmed">
              Polityka prywatności
            </Text>
          </Group>
        </Group>
      </Stack>
    </Container>
  );
}
