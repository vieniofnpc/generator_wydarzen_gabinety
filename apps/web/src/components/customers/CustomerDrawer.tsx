'use client';

// Side panel with the customer profile; opened from the customer list, bookings and calendar

import { Drawer } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CustomerProfile } from './CustomerProfile';

interface CustomerDrawerProps {
  customerId: string | null;
  onClose: () => void;
}

export function CustomerDrawer({ customerId, onClose }: CustomerDrawerProps) {
  const isMobile = useMediaQuery('(max-width: 768px)');

  return (
    <Drawer
      opened={customerId !== null}
      onClose={onClose}
      position="right"
      size={isMobile ? '100%' : 480}
      title="Profil klientki"
      zIndex={400} // above the booking modal in the calendar
    >
      {customerId && <CustomerProfile key={customerId} customerId={customerId} onDeleted={onClose} />}
    </Drawer>
  );
}
