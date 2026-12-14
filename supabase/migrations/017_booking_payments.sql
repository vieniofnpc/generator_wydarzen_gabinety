-- 017: opcjonalna płatność online (Paymove) przy rezerwacji
-- Rezerwacja powstaje zawsze (CONFIRMED); payment_status opisuje tylko płatność.
-- NONE = bez płatności online, PENDING = czeka na wpłatę, PAID = opłacona, FAILED = nieopłacona (do zapłaty na miejscu).
-- externalId płatności w Paymove = bookings.id.

ALTER TABLE bookings
  ADD COLUMN payment_status VARCHAR(10) NOT NULL DEFAULT 'NONE'
    CHECK (payment_status IN ('NONE', 'PENDING', 'PAID', 'FAILED')),
  ADD COLUMN payment_amount_grosze INTEGER CHECK (payment_amount_grosze > 0),
  ADD COLUMN payment_hash VARCHAR(64),
  ADD COLUMN payment_started_at TIMESTAMPTZ,
  ADD COLUMN payment_paid_at TIMESTAMPTZ;

-- Cron szuka tylko oczekujących płatności
CREATE INDEX idx_bookings_payment_pending
  ON bookings(payment_started_at)
  WHERE payment_status = 'PENDING';
