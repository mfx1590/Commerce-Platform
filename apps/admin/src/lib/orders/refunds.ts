/**
 * How much of an order may still be refunded, and the idempotency key that makes a refund safe to
 * retry. Integer minor units throughout; nothing here touches a float.
 */

import type { AdminComponents } from '../api/admin-client';

type Order = AdminComponents['Order'];
type Refund = AdminComponents['Refund'];

/** Captured payments, summed — what has actually been taken from the customer. */
export function capturedMinor(order: Pick<Order, 'payments'>): number {
  return order.payments
    .filter((payment) => payment.status === 'captured')
    .reduce((sum, payment) => sum + payment.amount.amount_minor, 0);
}

/**
 * Refunds that count against the ceiling: succeeded and pending both do (a pending refund is money
 * that is leaving), failed ones do not — the manager's ruling for window 7 applied on this side.
 */
export function refundedMinor(order: Pick<Order, 'refunds'>): number {
  return order.refunds
    .filter((refund: Refund) => refund.status !== 'failed')
    .reduce((sum, refund) => sum + refund.amount.amount_minor, 0);
}

/** The most one more refund may take: captured minus everything already refunded or pending. */
export function refundableMinor(order: Pick<Order, 'payments' | 'refunds'>): number {
  return Math.max(0, capturedMinor(order) - refundedMinor(order));
}

/**
 * What `support` may refund in one currency, from `store.settings.support_refund_limit_minor` (#969).
 *
 * The setting is a map from currency to a ceiling in that currency's minor units, compared without
 * conversion. Three outcomes, and the first two are opposites a reader must never confuse:
 * - `none`: the setting is absent, so support has NO ceiling in any currency;
 * - `not_allowed`: the setting exists and names no amount for this currency (or is `{}`), so support may
 *   not refund in it at all;
 * - `limit`: the ceiling per refund.
 * `unreadable` is a stored value of another shape (an old integer): nothing is claimed about it.
 */
export type RefundLimit =
  | { kind: 'none' }
  | { kind: 'not_allowed'; currency: string }
  | { kind: 'limit'; currency: string; minor: number }
  | { kind: 'unreadable' };

export function supportRefundLimit(
  /** `null`: the store could not be read, so nothing is claimed. */
  settings: Record<string, unknown> | null | undefined,
  currency: string,
): RefundLimit {
  if (settings === null) return { kind: 'unreadable' };
  if (settings === undefined || !Object.hasOwn(settings, 'support_refund_limit_minor')) {
    return { kind: 'none' };
  }
  const map = settings['support_refund_limit_minor'];
  if (map === undefined || map === null) return { kind: 'none' };
  if (typeof map !== 'object' || Array.isArray(map)) return { kind: 'unreadable' };
  const record = map as Record<string, unknown>;
  if (!Object.hasOwn(record, currency)) return { kind: 'not_allowed', currency };
  const minor = record[currency];
  return typeof minor === 'number' && Number.isInteger(minor) && minor >= 0
    ? { kind: 'limit', currency, minor }
    : { kind: 'unreadable' };
}

/**
 * One key per *attempt*, kept until the attempt succeeds.
 *
 * The contract makes `Idempotency-Key` mandatory so that a request which timed out after the
 * provider acted cannot refund twice. That only works if the retry carries the *same* key, and a
 * fresh key only after a success — which is exactly the rule this small object enforces. It is a
 * plain object rather than React state so the rule is testable on its own and the form cannot get
 * it subtly wrong by re-rendering.
 */
export interface IdempotencyKeyHolder {
  /** The key for the current attempt (minted lazily). */
  current(): string;
  /** After a success: the next attempt is a different refund and gets a different key. */
  succeeded(): void;
  /** After a failure of any kind: the next attempt is the same refund and keeps the key. */
  failed(): void;
}

export function idempotencyKeyHolder(mint: () => string = randomKey): IdempotencyKeyHolder {
  let key: string | null = null;
  return {
    current() {
      if (key === null) key = mint();
      return key;
    },
    succeeded() {
      key = null;
    },
    failed() {
      // Deliberately nothing: the key survives.
    },
  };
}

function randomKey(): string {
  return `refund-${crypto.randomUUID()}`;
}

/** The contract's `minLength: 8` on the header, checked before a request is even built. */
export function isValidIdempotencyKey(key: string): boolean {
  return key.length >= 8;
}
