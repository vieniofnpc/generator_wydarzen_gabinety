'use client';

import { Badge, Container, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';

// Przykładowe opinie — placeholder do podmiany po zebraniu realnych opinii klientów.
const TESTIMONIALS = [
  {
    quote:
      'Odkąd mam SlotBota, nie muszę już non-stop odbierać telefonu podczas zabiegów.',
    author: 'Anna, Studio Urody',
  },
  {
    quote: 'Klienci rezerwują wieczorem i w weekendy, a ja widzę wszystko rano w kalendarzu.',
    author: 'Michał, Warsztat Samochodowy',
  },
  {
    quote: 'Zero podwójnych rezerwacji od kiedy wdrożyliśmy bota na Messengerze.',
    author: 'Kasia, Salon Fryzjerski',
  },
];

const INDUSTRIES = ['Fryzjer', 'Salon kosmetyczny', 'Warsztat samochodowy', 'Gabinet fizjoterapii'];

export function SocialProof() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xl">
        Zaufali nam właściciele takich firm jak Twoja
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg" mb="xl">
        {TESTIMONIALS.map((t) => (
          <Paper key={t.author} withBorder p="lg">
            <Stack gap="sm">
              <Text size="sm" fs="italic">
                „{t.quote}"
              </Text>
              <Text size="sm" fw={600} c="dimmed">
                {t.author}
              </Text>
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
      <Group justify="center" gap="xs">
        {INDUSTRIES.map((industry) => (
          <Badge key={industry} size="lg" variant="outline" color="gray">
            {industry}
          </Badge>
        ))}
      </Group>
    </Container>
  );
}
