'use client';

import { Button, Container, Group, Paper, Stack, Title } from '@mantine/core';
import Link from 'next/link';

export function FinalCTA() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }}>
      <Paper p={{ base: 'xl', md: 60 }} radius="lg" style={{ background: 'var(--mantine-color-slotbotGreen-6)' }}>
        <Stack align="center" gap="lg" ta="center">
          <Title order={2} c="white">
            Przestań tracić rezerwacje przez nieodebrane telefony
          </Title>
          <Group>
            <Button component={Link} href="/auth/register" size="md" variant="white" color="slotbotGreen">
              Załóż darmowe konto
            </Button>
            <Button
              component={Link}
              href="mailto:kontakt@slotbot.pl"
              size="md"
              variant="outline"
              color="white"
            >
              Umów demo
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Container>
  );
}
