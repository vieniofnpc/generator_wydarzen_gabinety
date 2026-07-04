'use client';

import { Badge, Button, Container, List, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import Link from 'next/link';

// Ceny orientacyjne (placeholder) — do potwierdzenia przed uruchomieniem strony.
const PLANS = [
  {
    name: 'Starter',
    price: '99 zł',
    period: '/mies.',
    description: 'Dla małych salonów',
    features: ['1 pracownik', 'do 100 rezerwacji/mies.', 'Kalendarz i przypomnienia SMS'],
    cta: 'Wypróbuj za darmo',
    href: '/auth/register',
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '199 zł',
    period: '/mies.',
    description: 'Dla rozwijających się firm',
    features: [
      'do 5 pracowników',
      'Nielimitowane rezerwacje',
      'Statystyki i raporty',
      'Priorytetowe wsparcie',
    ],
    cta: 'Wypróbuj za darmo',
    href: '/auth/register',
    highlighted: true,
  },
  {
    name: 'Biznes',
    price: 'Kontakt',
    period: '',
    description: 'Dla sieci salonów i większych zespołów',
    features: ['Nielimitowani pracownicy', 'Wiele lokalizacji', 'Dedykowany opiekun'],
    cta: 'Skontaktuj się z nami',
    href: 'mailto:kontakt@slotbot.pl',
    highlighted: false,
  },
];

export function Pricing() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xs">
        Prosty cennik, bez ukrytych kosztów
      </Title>
      <Text ta="center" c="dimmed" mb="xl">
        Ceny orientacyjne — do potwierdzenia przed uruchomieniem strony.
      </Text>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
        {PLANS.map((plan) => (
          <Paper
            key={plan.name}
            withBorder
            p="lg"
            style={
              plan.highlighted
                ? { borderColor: 'var(--mantine-color-slotbotGreen-5)', borderWidth: 2 }
                : undefined
            }
          >
            <Stack gap="sm">
              {plan.highlighted && (
                <Badge color="slotbotGreen" w="fit-content">
                  Najpopularniejszy
                </Badge>
              )}
              <Text fw={700} size="lg">
                {plan.name}
              </Text>
              <Text size="sm" c="dimmed">
                {plan.description}
              </Text>
              <Text fw={700} fz={32}>
                {plan.price}
                <Text component="span" size="sm" c="dimmed" fw={400}>
                  {plan.period}
                </Text>
              </Text>
              <List
                spacing="xs"
                size="sm"
                icon={<IconCheck size={16} color="var(--mantine-color-slotbotGreen-6)" />}
              >
                {plan.features.map((feature) => (
                  <List.Item key={feature}>{feature}</List.Item>
                ))}
              </List>
              <Button
                component={Link}
                href={plan.href}
                color="slotbotGreen"
                variant={plan.highlighted ? 'filled' : 'outline'}
                fullWidth
                mt="sm"
              >
                {plan.cta}
              </Button>
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
    </Container>
  );
}
