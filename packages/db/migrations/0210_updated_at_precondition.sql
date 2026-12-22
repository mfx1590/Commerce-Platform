-- 0210 updated_at as an update precondition (#975). The Admin API takes an optional `expected_updated_at` on the
-- wholesale PATCHes of five records and applies the write only when the row's updated_at is exactly that instant.
-- Two things stood in the way.
--
-- 1. Precision. The API renders updated_at with millisecond precision (JSON, `Date.toISOString()`), the column held
--    microseconds: the value a client sends back could never equal the stored one. The five columns now store what
--    the API renders — timestamptz(3) — so the precondition is a plain equality at the stored precision. Existing
--    values round to the nearest millisecond (as Postgres rounds on assignment); every later write is rounded the
--    same way by the column type. The table rewrite is DDL: no trigger fires, no row security applies.
ALTER TABLE store           ALTER COLUMN updated_at TYPE timestamptz(3);
ALTER TABLE shipping_option ALTER COLUMN updated_at TYPE timestamptz(3);
ALTER TABLE campaign        ALTER COLUMN updated_at TYPE timestamptz(3);
ALTER TABLE segment         ALTER COLUMN updated_at TYPE timestamptz(3);
ALTER TABLE product_feed    ALTER COLUMN updated_at TYPE timestamptz(3);

-- 2. Two writes at one instant. now() is the transaction's START time: two updates of a row whose transactions
--    started in the same millisecond (or two updates inside one transaction) left the same updated_at, and a
--    precondition taken before the first would still pass after it. The trigger now guarantees that every update
--    moves updated_at forward: strictly increasing per row, on every table that has the trigger. It is the clock
--    whenever the clock has moved on; otherwise one millisecond after the previous value — so a row's updated_at
--    can run a few milliseconds ahead of the clock when it is written several times at once. Nothing reads
--    updated_at as a cursor or compares it to the clock at that resolution (checked for #975).
--    The trigger is BEFORE UPDATE everywhere (0009 and later); the TG_OP guard keeps an INSERT use harmless.
CREATE OR REPLACE FUNCTION app.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := greatest(now(), OLD.updated_at + interval '1 millisecond');
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;

-- 3. Taking an order number is not an edit of the store. Every order placed runs
--    `UPDATE store SET next_order_number = next_order_number + 1` (0006, app.assign_order_display_id), and the
--    store's set_updated_at trigger stamped the store each time: on a store that takes orders, updated_at moved with
--    every order, so a precondition on the store would be stale almost always — and it was never an honest
--    "last edited" either. The store's trigger now skips an update that moves the counter; only the order trigger
--    changes that column, and it changes nothing else.
DROP TRIGGER set_updated_at ON store;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON store
  FOR EACH ROW WHEN (NEW.next_order_number IS NOT DISTINCT FROM OLD.next_order_number)
  EXECUTE FUNCTION app.set_updated_at();
