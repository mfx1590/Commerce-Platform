/**
 * The rule builder emits exactly the `SegmentRules` JSON the contract defines (#149).
 *
 * `toRules` is a plain, pure function, so the acceptance criterion is testable without rendering anything.
 * The *structural* guarantee is the type: `toRules` returns `AdminComponents['SegmentRules']`, generated from
 * `admin-api.yaml`, so a shape the contract does not describe does not compile. These tests pin the
 * behaviour a type cannot: which values become numbers, which become arrays, what happens to an incomplete
 * row, and that the AND/OR nesting is the contract's and not an approximation of it.
 *
 * The end-to-end proof — the Admin API itself accepting the body — is `test-contract/marketing/marketing.test.ts`,
 * which posts this output to Prism and lets the spec validate it.
 */

import { describe, expect, it } from 'vitest';
import {
  SEGMENT_FIELDS,
  fieldHint,
  predicateFor,
  predicateProblem,
  toDraft,
  toRules,
  type DraftGroup,
} from '@/app/(store)/[storeId]/marketing/segments/_rules';

/** The store's currency, for the amounts; EUR has two decimals. */
const EUR = 'EUR';

const group = (...rows: { field: string; op: string; value: string }[]): DraftGroup => ({
  any: rows,
});

describe('toRules', () => {
  it('nests groups as AND and rows as OR, exactly as the contract does', () => {
    const rules = toRules(
      [
        group(
          { field: 'total_spent_minor', op: 'gte', value: '500.00' },
          { field: 'orders_count', op: 'gte', value: '3' },
        ),
        group({ field: 'consent', op: 'granted', value: 'email' }),
      ],
      EUR,
    );

    expect(rules).toEqual({
      v: 1,
      all: [
        {
          any: [
            { field: 'total_spent_minor', op: 'gte', value: 50_000 },
            { field: 'orders_count', op: 'gte', value: 3 },
          ],
        },
        { any: [{ field: 'consent', op: 'granted', value: 'email' }] },
      ],
    });
  });

  it('types each value the way its field requires', () => {
    const rules = toRules(
      [
        group({ field: 'orders_count', op: 'eq', value: '2' }),
        group({ field: 'last_order_at', op: 'after', value: '2026-01-01' }),
        group({ field: 'tags', op: 'includes', value: '  wholesale  ' }),
        group({ field: 'country', op: 'in', value: 'nl, de' }),
        group({
          field: 'customer_group_ids',
          op: 'not_in',
          value: '3f2a6d1e-4b7c-4a9e-8d5f-2c6b1a9e7d40',
        }),
      ],
      EUR,
    );

    const predicates = rules!.all.map((g) => g.any[0]);
    // A number, not the string the input gave us.
    expect(predicates[0]).toEqual({ field: 'orders_count', op: 'eq', value: 2 });
    // Normalised to ISO-8601 so a saved rule does not depend on the browser's date format.
    expect(predicates[1]).toEqual({
      field: 'last_order_at',
      op: 'after',
      value: new Date('2026-01-01').toISOString(),
    });
    expect(predicates[2]).toEqual({ field: 'tags', op: 'includes', value: 'wholesale' });
    // Comma-separated text becomes an array of upper-case codes, which is what the schema requires.
    expect(predicates[3]).toEqual({ field: 'country', op: 'in', value: ['NL', 'DE'] });
    expect(predicates[4]).toEqual({
      field: 'customer_group_ids',
      op: 'not_in',
      value: ['3f2a6d1e-4b7c-4a9e-8d5f-2c6b1a9e7d40'],
    });
  });

  it('emits every field and operator the closed set allows', () => {
    const sample: Record<string, string> = {
      orders_count: '3',
      total_spent_minor: '1000',
      last_order_at: '2026-01-01',
      tags: 'wholesale',
      consent: 'email',
      country: 'NL',
      customer_group_ids: '3f2a6d1e-4b7c-4a9e-8d5f-2c6b1a9e7d40',
    };
    for (const spec of SEGMENT_FIELDS) {
      for (const { op } of spec.ops) {
        const rules = toRules([group({ field: spec.field, op, value: sample[spec.field]! })], EUR);
        expect(rules, `${spec.field}.${op}`).not.toBeNull();
        expect(rules!.all[0]!.any[0]).toMatchObject({ field: spec.field, op });
      }
    }
  });

  it('is null while any row is incomplete, so half a rule is never sent', () => {
    expect(toRules([group({ field: 'orders_count', op: 'gte', value: '' })], EUR)).toBeNull();
    expect(toRules([group({ field: 'orders_count', op: 'gte', value: 'three' })], EUR)).toBeNull();
    expect(toRules([group({ field: 'country', op: 'in', value: 'nl' })], EUR)).not.toBeNull();
    expect(toRules([group({ field: 'country', op: 'in', value: 'netherlands' })], EUR)).toBeNull();
    expect(toRules([group({ field: 'consent', op: 'granted', value: '' })], EUR)).toBeNull();
  });

  it('treats no groups as every customer, not as nobody', () => {
    // `all: []` is the contract's "no constraints"; an empty group would match nobody, so it is dropped
    // rather than sent — the schema requires `any` to have at least one predicate.
    expect(toRules([], EUR)).toEqual({ v: 1, all: [] });
    expect(toRules([{ any: [] }], EUR)).toEqual({ v: 1, all: [] });
  });

  it('never emits an operator the field does not allow', () => {
    // `gte` is not one of the `tags` operators, so the row is incomplete rather than quietly sent.
    expect(toRules([group({ field: 'tags', op: 'gte', value: 'wholesale' })], EUR)).toBeNull();
    expect(predicateProblem({ field: 'tags', op: 'gte', value: 'x' }, EUR)).toMatch(/comparison/);
  });
});

describe('predicateFor', () => {
  it('switches the operator with the field, so no row is left in an impossible state', () => {
    for (const spec of SEGMENT_FIELDS) {
      const row = predicateFor(spec.field);
      expect(row.field).toBe(spec.field);
      expect(spec.ops.some((o) => o.op === row.op)).toBe(true);
    }
  });
});

describe('toDraft', () => {
  it('round-trips saved rules back into editable rows', () => {
    const rules = toRules(
      [
        group(
          { field: 'total_spent_minor', op: 'gte', value: '500.00' },
          { field: 'country', op: 'in', value: 'NL, DE' },
        ),
      ],
      EUR,
    );
    const draft = toDraft(rules, EUR);

    expect(draft).toEqual([
      {
        any: [
          { field: 'total_spent_minor', op: 'gte', value: '500.00' },
          { field: 'country', op: 'in', value: 'NL, DE' },
        ],
      },
    ]);
    // And back again unchanged, which is what makes editing a saved segment safe.
    expect(toRules(draft, EUR)).toEqual(rules);
  });

  it('yields an empty draft for anything it does not recognise instead of throwing', () => {
    for (const bad of [null, undefined, 42, 'rules', {}, { all: 'nope' }, { v: 1 }]) {
      expect(toDraft(bad, EUR)).toEqual([]);
    }
  });
});

describe('total spent is typed in the store’s currency and sent in minor units (#976 review)', () => {
  const spent = (value: string) => [group({ field: 'total_spent_minor', op: 'gte', value })];
  const minor = (value: number) => ({
    v: 1,
    all: [{ any: [{ field: 'total_spent_minor', op: 'gte', value }] }],
  });

  it('EUR: 100 is 10 000 minor units, 99.50 is 9 950 — and back', () => {
    expect(toRules(spent('100'), 'EUR')).toEqual(minor(10_000));
    expect(toRules(spent('99.50'), 'EUR')).toEqual(minor(9_950));
    expect(toDraft(minor(10_000), 'EUR')[0]!.any[0]!.value).toBe('100.00');
    expect(toRules(toDraft(minor(9_950), 'EUR'), 'EUR')).toEqual(minor(9_950));
  });

  it('JPY has no decimals: 100 is 100 — and back; a fraction is refused in words', () => {
    expect(toRules(spent('100'), 'JPY')).toEqual(minor(100));
    expect(toDraft(minor(100), 'JPY')[0]!.any[0]!.value).toBe('100');
    expect(toRules(spent('99.50'), 'JPY')).toBeNull();
    expect(predicateProblem(spent('99.50')[0]!.any[0]!, 'JPY')).toBe(
      'JPY amounts have no decimal places',
    );
  });

  it('no currency: the amount is neither shown nor sent, and says why', () => {
    const draft = toDraft(minor(10_000), null);
    // Never the minor units as if they were the amount.
    expect(draft[0]!.any[0]!.value).toBe('');
    expect(toRules(draft, null)).toBeNull();
    expect(toRules(spent('100'), null)).toBeNull();
    expect(predicateProblem(spent('100')[0]!.any[0]!, null)).toContain(
      'currency could not be read',
    );
  });

  it('the field names the currency', () => {
    const spec = SEGMENT_FIELDS.find((f) => f.field === 'total_spent_minor')!;
    expect(fieldHint(spec, 'JPY')).toContain('type 100 for 100 JPY');
  });
});

describe('a saved last order date (#976 review)', () => {
  const at = (value: string) => ({
    v: 1,
    all: [{ any: [{ field: 'last_order_at', op: 'after', value }] }],
  });

  it('is shown as the UTC day a date input takes, and an untouched one goes back exactly', () => {
    for (const value of [
      '2026-01-15T00:00:00.000Z',
      '2026-01-15T13:45:10Z',
      '2026-01-16T01:00:00+09:00',
    ]) {
      const draft = toDraft(at(value), 'EUR');
      expect(draft[0]!.any[0]!.value, value).toBe('2026-01-15');
      expect(toRules(draft, 'EUR'), value).toEqual(at(value));
    }
  });

  it('a changed one is that day at 00:00 UTC', () => {
    const draft = toDraft(at('2026-01-15T13:45:10Z'), 'EUR');
    draft[0]!.any[0]!.value = '2026-02-01';
    expect(toRules(draft, 'EUR')).toEqual(at('2026-02-01T00:00:00.000Z'));
  });
});
