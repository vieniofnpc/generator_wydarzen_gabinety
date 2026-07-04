'use client';

import { Container, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { AdminPanelMockup } from './mockups/AdminPanelMockup';
import { ChatMockup } from './mockups/ChatMockup';

export function Demo() {
  return (
    <Container size="lg" py={{ base: 40, md: 80 }} id="demo">
      <Title order={2} ta="center" mb="xl">
        Zobacz SlotBot w akcji
      </Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
        <Stack gap="sm" align="center">
          <AdminPanelMockup />
          <Text size="sm" c="dimmed" ta="center">
            Panel administracyjny — wszystkie wizyty w jednym miejscu
          </Text>
        </Stack>
        <Stack gap="sm" align="center">
          <ChatMockup />
          <Text size="sm" c="dimmed" ta="center">
            Rozmowa na Messengerze — klientka rezerwuje sama
          </Text>
        </Stack>
      </SimpleGrid>
    </Container>
  );
}
