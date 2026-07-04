'use client';

import { Badge, Button, Container, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import Link from 'next/link';
import { AdminPanelMockup } from './mockups/AdminPanelMockup';
import { ChatMockup } from './mockups/ChatMockup';

function scrollToDemo() {
  document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' });
}

export function Hero() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing={{ base: 40, md: 60 }}>
        <Stack justify="center" gap="lg">
          <Badge size="lg" variant="light" color="slotbotGreen">
            Bot rezerwacyjny na Messengerze
          </Badge>
          <Title order={1} fz={{ base: 32, md: 44 }} lh={1.15}>
            Koniec z przegapionymi rezerwacjami
          </Title>
          <Text size="lg" c="dimmed">
            SlotBot to bot na Messengerze, który sam umawia wizyty w Twoim salonie — 24
            godziny na dobę, bez telefonów i bez pomyłek w kalendarzu.
          </Text>
          <Group>
            <Button component={Link} href="/auth/register" size="md" color="slotbotGreen">
              Załóż darmowe konto
            </Button>
            <Button onClick={scrollToDemo} size="md" variant="default">
              Zobacz jak to działa
            </Button>
          </Group>
          <Group gap="xs">
            <IconCheck size={16} color="var(--mantine-color-slotbotGreen-6)" />
            <Text size="sm" c="dimmed">
              Bez karty płatniczej · Konfiguracja w 5 minut
            </Text>
          </Group>
        </Stack>

        <Stack justify="center" gap="lg">
          <ChatMockup compact />
          <AdminPanelMockup compact />
        </Stack>
      </SimpleGrid>
    </Container>
  );
}
