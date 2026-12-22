/** #922: the cancel reason codes and the note limit, against `admin-api.yaml`, and the schema that sends them. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { orderCancelSchema } from '@/lib/forms/schemas';
import {
  CANCEL_NOTE_MAX,
  CANCEL_REASON_CODES,
  cancelReasonLabel,
} from '@/lib/orders/cancel-reasons';

// Read as text (as the other drift tests here do): the admin has no YAML parser on this branch.
const yaml = readFileSync(
  resolve(process.cwd(), '../../packages/contracts/openapi/admin-api.yaml'),
  'utf8',
).replace(/\r\n/g, '\n');

describe('pinned to the contract', () => {
  it('offers exactly the contract’s codes, in its order', () => {
    const block = yaml.slice(yaml.indexOf('\n    OrderCancelReasonCode:'));
    const codes = /enum: \[([^\]]+)\]/
      .exec(block)?.[1]
      ?.split(',')
      .map((code) => code.trim());
    expect(CANCEL_REASON_CODES).toEqual(codes);
  });

  it('the note limit is cancelOrder’s maxLength, and the code is the one required field', () => {
    const op = yaml.slice(yaml.indexOf('operationId: cancelOrder\n'));
    const body = op.slice(0, op.indexOf('responses:'));
    expect(/required: \[([^\]]+)\]/.exec(body)?.[1]).toBe('reason_code');
    expect(Number(/note:[\s\S]*?maxLength: (\d+)/.exec(body)?.[1])).toBe(CANCEL_NOTE_MAX);
  });
});

describe('the schema', () => {
  it('a code is required, and only a contract one', () => {
    for (const reason_code of [undefined, '', 'out of stock', 'OTHER', '__proto__', 'toString']) {
      expect(orderCancelSchema.safeParse({ reason_code }).success).toBe(false);
    }
  });

  it('a note is trimmed, an empty one is left out, and 501 characters are refused', () => {
    expect(orderCancelSchema.parse({ reason_code: 'other', note: '  ' })).toEqual({
      reason_code: 'other',
      note: undefined,
    });
    expect(orderCancelSchema.parse({ reason_code: 'other', note: ' late ' }).note).toBe('late');
    expect(
      orderCancelSchema.safeParse({ reason_code: 'other', note: 'x'.repeat(500) }).success,
    ).toBe(true);
    expect(
      orderCancelSchema.safeParse({ reason_code: 'other', note: 'x'.repeat(501) }).success,
    ).toBe(false);
  });

  it('labels read as words; an unknown code is shown rather than hidden', () => {
    expect(cancelReasonLabel('out_of_stock')).toBe('Out of stock');
    expect(cancelReasonLabel('carrier_lost')).toBe('carrier lost');
    expect(cancelReasonLabel('__proto__')).toBe('  proto  ');
  });
});
