-- 0211 store.settings cleanup for two shape changes (#969, #972). `settings` is replaced as a whole by updateStore
-- and checked on every write, so a stored value in a shape the core no longer accepts would make EVERY later update
-- of that store answer 422. Both are rewritten here, in every store of every organization.
--
-- Managed Postgres (#497): the migration role owns `store` but does not bypass row security, and FORCE makes an owner
-- obey the policies — with no tenant context the UPDATEs would see no row. FORCE is lifted for this transaction only
-- and restored below (README "Migrations on managed Postgres"). A backfill is not an edit of the store: the
-- set_updated_at trigger is off while it runs, so no store's updated_at moves.
ALTER TABLE store NO FORCE ROW LEVEL SECURITY;
ALTER TABLE store DISABLE TRIGGER set_updated_at;

-- (a) #969: `support_refund_limit_minor` was one integer compared against refunds in any currency. It is now a map
--     of currency → minor units of THAT currency. A stored non-negative integer n becomes { <default_currency>: n }
--     (what it meant for the store's own currency). Anything else that is not already a map — a string, a negative
--     or fractional number, a number too large to be an amount (above 2^53 - 1, the largest integer JSON carries
--     exactly; it would also overflow the bigint cast and abort the migration), null — becomes {}: the setting stays
--     PRESENT with no currency listed, which refuses every support refund. It must never turn into "absent", which
--     means no ceiling.
UPDATE store
   SET settings = jsonb_set(
         settings,
         '{support_refund_limit_minor}',
         -- Two CASEs on purpose: only a CASE guarantees the order of evaluation, so the numeric casts below can
         -- never run on a value that is not a JSON number (`"no limit"` would abort the whole migration).
         CASE
           WHEN jsonb_typeof(settings -> 'support_refund_limit_minor') = 'number' THEN
             CASE
               WHEN (settings ->> 'support_refund_limit_minor')::numeric >= 0
                    AND (settings ->> 'support_refund_limit_minor')::numeric <= 9007199254740991
                    AND (settings ->> 'support_refund_limit_minor')::numeric
                        = trunc((settings ->> 'support_refund_limit_minor')::numeric)
                 THEN jsonb_build_object(
                        default_currency::text,
                        trunc((settings ->> 'support_refund_limit_minor')::numeric)::bigint)
               ELSE '{}'::jsonb
             END
           ELSE '{}'::jsonb
         END)
 WHERE settings ? 'support_refund_limit_minor'
   AND jsonb_typeof(settings -> 'support_refund_limit_minor') <> 'object';

-- (b) #972: `shipping.services` was accepted and read by nothing (the shipping options' own `service` decides what a
--     carrier is asked for). The core now refuses it; stored values are removed. The rest of `shipping` stays.
UPDATE store
   SET settings = settings #- '{shipping,services}'
 WHERE settings #> '{shipping,services}' IS NOT NULL;

ALTER TABLE store ENABLE TRIGGER set_updated_at;
ALTER TABLE store FORCE ROW LEVEL SECURITY;
