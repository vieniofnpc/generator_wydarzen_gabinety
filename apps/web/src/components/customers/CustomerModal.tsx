'use client';

// Centered modal with the customer profile; opened from the customer list, bookings and calendar

import { Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CustomerProfile } from './CustomerProfile';

interface CustomerModalProps {
  customerId: string | null;
  onClose: () => void;
}

export function CustomerModal({ customerId, onClose }: CustomerModalProps) {
  const isMobile = useMediaQuery('(max-width: 768px)');

  return (
    <Modal
      opened={customerId !== null}
      onClose={onClose}
      centered
      size="lg"
      fullScreen={isMobile}
      title="Profil klientki"
      zIndex={400} // above the booking modal in the calendar
    >
      {customerId && <CustomerProfile key={customerId} customerId={customerId} onDeleted={onClose} />}
    </Modal>
  );
}
