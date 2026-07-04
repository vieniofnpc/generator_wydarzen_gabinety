'use client';

import { Container, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconBrandMessenger, IconCalendarCheck, IconCalendarEvent } from '@tabler/icons-react';

const STEPS = [
  {
    icon: IconBrandMessenger,
    title: 'Klientka pisze do Ciebie na Messengerze',
    text: 'Wystarczy, że napisze wiadomość na Twoją stronę firmową na Facebooku — o dowolnej porze.',
  },
  {
    icon: IconCalendarEvent,
    title: 'Bot pokazuje wolne terminy',
    text: 'SlotBot automatycznie sprawdza Twój grafik i proponuje dostępne godziny.',
  },
  {
    icon: IconCalendarCheck,
    title: 'Wizyta trafia do kalendarza',
    text: 'Rezerwacja pojawia się w Twoim panelu od razu, gotowa do potwierdzenia.',
  },
];

export function Solution() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xl">
        Jak to działa
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xl">
        {STEPS.map((step, i) => (
          <Stack key={step.title} align="center" ta="center" gap="sm">
            <ThemeIcon size={56} radius="xl" color="slotbotGreen">
              <step.icon size={28} />
            </ThemeIcon>
            <Text size="sm" fw={700} c="slotbotGreen.6">
              Krok {i + 1}
            </Text>
            <Text fw={600}>{step.title}</Text>
            <Text size="sm" c="dimmed">
              {step.text}
            </Text>
          </Stack>
        ))}
      </SimpleGrid>
    </Container>
  );
}
