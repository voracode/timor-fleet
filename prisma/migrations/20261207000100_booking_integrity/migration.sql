-- Timor Fleet — booking integrity & data-quality constraints
-- Hand-written migration: none of this can be expressed in schema.prisma.
-- Requires PostgreSQL 13+ (btree_gist is a "trusted" extension, so no superuser needed on 13+).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Anti-double-booking
--    A vehicle cannot have two ACTIVE bookings whose [start_time, effective_end_time)
--    ranges overlap. effective_end_time already includes the vehicle's buffer_hours.
--    - '[)' (half-open): a booking may start exactly when the previous buffer ends.
--    - Inactive states are excluded from the constraint, which frees the slot:
--        COMPLETED (e.g. early return), CANCELLED, EXPIRED.
--    - Violations raise SQLSTATE 23P01 (exclusion_violation); map it to HTTP 409 in the API.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_vehicle_overlap"
  EXCLUDE USING gist (
    "vehicle_id" WITH =,
    tstzrange("start_time", "effective_end_time", '[)') WITH &&
  )
  WHERE ("status" IN ('PENDING_PAYMENT', 'WAITING_VERIFICATION', 'CONFIRMED', 'ONGOING'));

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Time-range sanity
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_time_order_chk"
    CHECK ("end_time" > "start_time" AND "effective_end_time" >= "end_time"),
  ADD CONSTRAINT "bookings_timezone_chk"
    CHECK ("timezone" = 'Asia/Dili');

ALTER TABLE "booking_extensions"
  ADD CONSTRAINT "booking_extensions_time_order_chk"
    CHECK ("new_end_time" > "previous_end_time");

ALTER TABLE "vehicle_swaps"
  ADD CONSTRAINT "vehicle_swaps_distinct_chk"
    CHECK ("old_vehicle_id" <> "new_vehicle_id");

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Currency is USD only, everywhere money is stored
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "vehicles"             ADD CONSTRAINT "vehicles_currency_usd_chk"             CHECK ("currency" = 'USD');
ALTER TABLE "bookings"             ADD CONSTRAINT "bookings_currency_usd_chk"             CHECK ("currency" = 'USD');
ALTER TABLE "payments"             ADD CONSTRAINT "payments_currency_usd_chk"             CHECK ("currency" = 'USD');
ALTER TABLE "operational_expenses" ADD CONSTRAINT "operational_expenses_currency_usd_chk" CHECK ("currency" = 'USD');
ALTER TABLE "vehicle_maintenances" ADD CONSTRAINT "vehicle_maintenances_currency_usd_chk" CHECK ("currency" = 'USD');
ALTER TABLE "booking_extensions"   ADD CONSTRAINT "booking_extensions_currency_usd_chk"   CHECK ("currency" = 'USD');
ALTER TABLE "driver_profiles"      ADD CONSTRAINT "driver_profiles_currency_usd_chk"      CHECK ("currency" = 'USD');

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Money & numeric ranges
--    Payments are always positive; refunds are expressed by type = 'REFUND'.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive_chk" CHECK ("amount" > 0);

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_amounts_chk"
    CHECK ("base_amount" >= 0 AND "extra_fees" >= 0 AND "deposit_amount" >= 0
       AND "overtime_fee" >= 0 AND "total_amount" >= 0);

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_prices_chk"
    CHECK ("base_price_per_day" >= 0 AND "overtime_price_per_hour" >= 0 AND "deposit_amount" >= 0),
  ADD CONSTRAINT "vehicles_specs_chk"
    CHECK ("seat_capacity" > 0 AND "buffer_hours" >= 0 AND "current_odometer" >= 0
       AND "year" BETWEEN 1990 AND 2100);

ALTER TABLE "booking_extensions"
  ADD CONSTRAINT "booking_extensions_amount_chk" CHECK ("additional_amount" >= 0);

ALTER TABLE "operational_expenses"
  ADD CONSTRAINT "operational_expenses_amount_chk" CHECK ("amount" >= 0);

ALTER TABLE "vehicle_maintenances"
  ADD CONSTRAINT "vehicle_maintenances_cost_chk" CHECK ("cost" >= 0);

ALTER TABLE "driver_profiles"
  ADD CONSTRAINT "driver_profiles_allowance_chk" CHECK ("daily_allowance" >= 0),
  ADD CONSTRAINT "driver_profiles_commission_chk" CHECK ("commission_rate" >= 0 AND "commission_rate" <= 1);

ALTER TABLE "handovers"
  ADD CONSTRAINT "handovers_odometer_chk" CHECK ("odometer" >= 0);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. i18n JSONB must be an object that contains the "en" fallback
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_description_i18n_chk"
    CHECK (jsonb_typeof("description_i18n") = 'object' AND "description_i18n" ? 'en'),
  ADD CONSTRAINT "vehicles_terms_i18n_chk"
    CHECK (jsonb_typeof("terms_i18n") = 'object' AND "terms_i18n" ? 'en'),
  ADD CONSTRAINT "vehicles_images_json_chk"
    CHECK (jsonb_typeof("images_json") = 'array');

ALTER TABLE "notification_templates"
  ADD CONSTRAINT "notification_templates_body_i18n_chk"
    CHECK (jsonb_typeof("body_i18n") = 'object' AND "body_i18n" ? 'en'),
  ADD CONSTRAINT "notification_templates_subject_i18n_chk"
    CHECK ("subject_i18n" IS NULL
        OR (jsonb_typeof("subject_i18n") = 'object' AND "subject_i18n" ? 'en'));

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. audit_logs is append-only
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION audit_logs_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% blocked)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_block_mutation();
