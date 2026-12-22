// The built-in manual provider and the order metadata keys that are the core's own (#918 / #932 review). No database.
import { describe, expect, it } from 'vitest';
import { manualPaymentProvider, type RefundInput } from '../src/lib/payment-seam';
import { INTERNAL_ORDER_METADATA_KEYS, stripInternalMetadata } from '../src/modules/orders';

const refundOf = (idempotencyKey: string) =>
  manualPaymentProvider.refund({
    providerPaymentId: 'manpay_one-payment',
    idempotencyKey,
  } as RefundInput);

describe('manual provider refund ids', () => {
  it('one id per refund, not per payment: two refunds of one payment differ, a retry of one key is the same refund', async () => {
    const first = await refundOf('store:first-partial');
    const second = await refundOf('store:second-partial');
    expect(first.providerRefundId).toMatch(/^manref_[0-9a-f]{32}$/);
    expect(second.providerRefundId).not.toBe(first.providerRefundId);
    expect((await refundOf('store:first-partial')).providerRefundId).toBe(first.providerRefundId);
  });
});

describe('order metadata the Store API never shows', () => {
  it('fraud and refund_attention are stripped; the storefront’s own keys stay', () => {
    expect(INTERNAL_ORDER_METADATA_KEYS).toEqual(['fraud', 'refund_attention']);
    expect(
      stripInternalMetadata({
        fraud: { status: 'review' },
        refund_attention: { refund_id: 'r', reason: 'x', at: 't' },
        gift_note: 'happy birthday',
      }),
    ).toEqual({ gift_note: 'happy birthday' });
  });
});
