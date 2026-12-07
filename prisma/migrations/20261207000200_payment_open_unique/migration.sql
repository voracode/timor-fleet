-- At most ONE open payment attempt per (booking, type, method).
-- "Open" = PENDING (e.g. Stripe PaymentIntent created, bank-transfer proof not yet uploaded) or
-- PENDING_VERIFICATION (proof uploaded, waiting for an admin). Without this, two simultaneous
-- "Pay now" requests could create two Stripe PaymentIntents and let the customer pay twice.
-- The API reuses the existing open attempt when this index rejects a second one.
-- Refunds are excluded: a booking can legitimately have several in flight.
CREATE UNIQUE INDEX "payments_one_open_attempt_idx"
  ON "payments" ("booking_id", "type", "method")
  WHERE "status" IN ('PENDING', 'PENDING_VERIFICATION') AND "type" <> 'REFUND';
