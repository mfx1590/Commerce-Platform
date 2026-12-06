-- 0212 order cancel reason code (#922). cancelOrder took one unbounded free-text `reason`, copied into the
-- append-only audit log and into the order.cancelled event. It now takes a reason CODE plus an optional note of at
-- most 500 characters. The code gets its own column; `cancel_reason` keeps the note (the only free text, on the
-- order only, removed by customer erasure).
ALTER TABLE "order"
  ADD COLUMN cancel_reason_code text
    CHECK (cancel_reason_code IN ('customer_request', 'payment_failed', 'fraud', 'out_of_stock', 'duplicate', 'other'));

COMMENT ON COLUMN "order".cancel_reason_code IS
  'Why the order was cancelled (#922); null while it is not cancelled. The free-text note, if any, is cancel_reason.';

-- Existing cancelled orders, in every store (FORCE lifted and restored, trigger off: see 0211 and the README).
--   * A cancel made by the Stripe webhook wrote exactly `payment_intent.canceled at stripe`, optionally followed by
--     ` (<stripe cancellation_reason>)`. Those become payment_failed; the note keeps Stripe's own reason value (an
--     enum such as requested_by_customer — never free text), or nothing.
--   * Every other cancelled order becomes `other`, its text kept as the note, cut to 500 characters.
-- Only that exact shape is recognised: a reason a person typed that merely starts like it is `other`.
ALTER TABLE "order" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "order" DISABLE TRIGGER set_updated_at;

UPDATE "order"
   SET cancel_reason_code = CASE
         WHEN cancel_reason ~ '^payment_intent\.canceled at stripe( \([a-z_]+\))?$' THEN 'payment_failed'
         ELSE 'other'
       END,
       cancel_reason = CASE
         WHEN cancel_reason ~ '^payment_intent\.canceled at stripe( \([a-z_]+\))?$'
           THEN substring(cancel_reason FROM '^payment_intent\.canceled at stripe \(([a-z_]+)\)$')
         ELSE left(cancel_reason, 500)
       END
 WHERE status = 'cancelled'
   AND cancel_reason_code IS NULL;

ALTER TABLE "order" ENABLE TRIGGER set_updated_at;
ALTER TABLE "order" FORCE ROW LEVEL SECURITY;
