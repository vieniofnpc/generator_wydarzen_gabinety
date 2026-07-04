'use client';

import { Container, Paper, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import {
  IconBellRinging,
  IconCalendar,
  IconChartBar,
  IconHistory,
  IconScissors,
  IconUsers,
} from '@tabler/icons-react';

const FEATURES = [
  {
    icon: IconCalendar,
    title: 'Kalendarz wizyt',
    text: 'Widok dnia, tygodnia i miesiąca — zawsze wiesz, co się dzieje.',
  },
  {
    icon: IconScissors,
    title: 'Zabiegi i cennik',
    text: 'Zarządzaj listą usług i cenami w kilka kliknięć.',
  },
  {
    icon: IconUsers,
    title: 'Pracownicy i grafiki',
    text: 'Przypisuj zabiegi do konkretnych osób i ustalaj godziny pracy.',
  },
  {
    icon: IconHistory,
    title: 'Historia klientek',
    text: 'Zobacz, kto i kiedy był u Ciebie oraz co rezerwował.',
  },
  {
    icon: IconBellRinging,
    title: 'Przypomnienia SMS i e-mail',
    text: 'Mniej nieobecności — klientki dostają przypomnienie przed wizytą.',
  },
  {
    icon: IconChartBar,
    title: 'Statystyki i raporty',
    text: 'Sprawdź, które zabiegi się sprzedają i kiedy masz najwięcej klientek.',
  },
];

export function Features() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xl">
        Wszystko, czego potrzebuje Twój salon
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
        {FEATURES.map((feature) => (
          <Paper key={feature.title} withBorder p="lg">
            <Stack gap="sm">
              <ThemeIcon size={44} radius="md" variant="light" color="slotbotGreen">
                <feature.icon size={24} />
              </ThemeIcon>
              <Text fw={600}>{feature.title}</Text>
              <Text size="sm" c="dimmed">
                {feature.text}
              </Text>
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
    </Container>
  );
}
