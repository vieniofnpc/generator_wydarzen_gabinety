'use client';

import { Container, Paper, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconCalendarX, IconMoonStars, IconPhoneOff } from '@tabler/icons-react';

const PROBLEMS = [
  {
    icon: IconPhoneOff,
    title: 'Nieodebrane telefony',
    text: 'Klientka dzwoni w czasie zabiegu, nikt nie odbiera — i rezerwuje wizytę gdzie indziej.',
  },
  {
    icon: IconCalendarX,
    title: 'Podwójne rezerwacje',
    text: 'Ktoś umówił się telefonicznie, ktoś inny przez Facebooka — i nagle dwie osoby na ten sam termin.',
  },
  {
    icon: IconMoonStars,
    title: 'Wiadomości po godzinach',
    text: 'Klienci piszą wieczorem i w weekendy, a Ty odpowiadasz dopiero rano — jeśli w ogóle pamiętasz.',
  },
];

export function Problem() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xl">
        Znasz to?
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg">
        {PROBLEMS.map((item) => (
          <Paper key={item.title} withBorder p="lg">
            <Stack gap="sm">
              <ThemeIcon size={44} radius="md" variant="light" color="slotbotGreen">
                <item.icon size={24} />
              </ThemeIcon>
              <Text fw={600}>{item.title}</Text>
              <Text size="sm" c="dimmed">
                {item.text}
              </Text>
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
    </Container>
  );
}
