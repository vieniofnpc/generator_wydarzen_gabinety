'use client';

import { Accordion, Container, Title } from '@mantine/core';

const QUESTIONS = [
  {
    question: 'Czy trzeba mieć Facebooka?',
    answer:
      'Tak, SlotBot działa jako bot na Twojej stronie firmowej na Facebooku. Jeśli jej nie masz, pomożemy Ci ją założyć.',
  },
  {
    question: 'Czy można zmienić godziny pracy?',
    answer:
      'Tak, w każdej chwili możesz zmienić grafik pracy w panelu administracyjnym — bot od razu zacznie proponować nowe terminy.',
  },
  {
    question: 'Ile kosztuje wdrożenie?',
    answer:
      'Konfiguracja konta jest bezpłatna i zajmuje kilka minut. Płacisz dopiero za wybrany plan miesięczny.',
  },
  {
    question: 'Czy moje dane są bezpieczne?',
    answer: 'Tak, wszystkie dane przechowujemy zgodnie z RODO na zabezpieczonych serwerach.',
  },
  {
    question: 'Co jeśli będę mieć pytania?',
    answer: 'Nasz zespół wsparcia odpowiada w ciągu jednego dnia roboczego.',
  },
];

export function FAQ() {
  return (
    <Container size="sm" py={{ base: 40, md: 80 }}>
      <Title order={2} ta="center" mb="xl">
        Najczęściej zadawane pytania
      </Title>
      <Accordion variant="separated">
        {QUESTIONS.map((item) => (
          <Accordion.Item key={item.question} value={item.question}>
            <Accordion.Control>{item.question}</Accordion.Control>
            <Accordion.Panel>{item.answer}</Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </Container>
  );
}
