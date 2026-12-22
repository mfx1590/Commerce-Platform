-- 0209 one row per provider refund (#918). A refund the PSP made is recorded exactly once: the refund use case and
-- the refund reconciliation both find a row by provider_refund_id, and until now nothing but that lookup kept a second
-- row for the same provider refund out — two rows mean our books and accounting show twice the money the PSP moved.
-- The index is the backstop under both writers. Rows without a provider id (a refund the provider refused before it
-- had one, a recorded failed attempt) stay outside it.
--
-- Fails, and changes nothing, when two rows already share a provider_refund_id: such rows are a books problem to
-- settle by hand first, never something a migration picks a winner for.
CREATE UNIQUE INDEX refund_provider_refund_id_key ON refund (provider_refund_id) WHERE provider_refund_id IS NOT NULL;
