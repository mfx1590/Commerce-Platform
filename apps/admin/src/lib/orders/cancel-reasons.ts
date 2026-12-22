/**
 * Why an order was cancelled (#922): the contract's `OrderCancelReasonCode`, with the words staff read.
 *
 * The code goes on the order, into the audit log and into `order.cancelled`. A note is optional free text
 * that stays on the order only: the audit log records just that one was given, no event carries it, and
 * customer erasure removes it. `test/cancel-reasons.test.ts` pins the codes and the limit to the yaml.
 *
 * Pure: no `next/*`, no I/O.
 */
import type { AdminComponents } from '../api/admin-client';

export type CancelReasonCode = AdminComponents['OrderCancelReasonCode'];

/** Every code, in the order the select offers them. `satisfies` fails typecheck when the contract gains one. */
export const CANCEL_REASON_LABELS = {
  customer_request: 'Customer asked',
  payment_failed: 'Payment failed',
  fraud: 'Suspected fraud',
  out_of_stock: 'Out of stock',
  duplicate: 'Duplicate order',
  other: 'Other',
} as const satisfies Record<CancelReasonCode, string>;

export const CANCEL_REASON_CODES = Object.keys(CANCEL_REASON_LABELS) as CancelReasonCode[];

/** `cancelOrder`'s `note`: `maxLength: 500`. */
export const CANCEL_NOTE_MAX = 500;

export const CANCEL_NOTE_PRIVACY =
  'Kept on the order, never in the audit log, removed by customer erasure.';

/**
 * A guest order has no customer, and erasure selects orders by customer (#1012): nothing would ever remove its
 * note, so the line that says it would is not shown there.
 */
export const CANCEL_NOTE_PRIVACY_GUEST =
  'Kept on the order and never in the audit log. This is a guest order, so customer erasure does not remove it (#1012).';

/** The note's length as the core counts it: in characters (code points), so an emoji is one, not two. */
export function noteLength(note: string): number {
  return [...note.trim()].length;
}

export function isCancelReasonCode(value: unknown): value is CancelReasonCode {
  return typeof value === 'string' && Object.hasOwn(CANCEL_REASON_LABELS, value);
}

/** The words for a code; an unknown one is shown as it is rather than hidden. */
export function cancelReasonLabel(code: string): string {
  return isCancelReasonCode(code) ? CANCEL_REASON_LABELS[code] : code.replaceAll('_', ' ');
}
