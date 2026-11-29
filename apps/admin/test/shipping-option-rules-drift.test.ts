/**
 * The drift guard for a `shipping_option`'s `rules` (#870 item 7, B2).
 *
 * `rules` is `{ type: object, additionalProperties: true }` in the contract — it says nothing about
 * which keys exist or what they do. The answer lives in **window 8's module**, in `parseRules`
 * (`apps/core/src/modules/shipping/rate-shopping.ts`), and this app's form makes four claims about
 * it that a merchant acts on:
 *
 * - these four keys, and no others, are read;
 * - `live` is true only for the literal `true`;
 * - a negative or fractional number is **ignored** by the core, so the form refuses it rather than
 *   storing a rule that does nothing;
 * - `live` without a `service` means no carrier is called at all.
 *
 * And one claim about the registry: `updateShippingOption` **replaces** the whole jsonb, which is
 * why a patch is a read-modify-write.
 *
 * It reads those files as text, deliberately: importing across an app boundary is not allowed here
 * (`@platform/*` public APIs only), and the lines are literal. Same trick as
 * `test/store-settings-drift.test.ts` and `test/action-permissions.test.ts`.
 *
 * The lesson this file exists for: the #971 review caught the Shipping card claiming that
 * `store.settings.shipping.services` narrowed live shopping, when the real narrowing came from the
 * option rows. The claim was wrong AND the guard that was supposed to catch it pinned the consumer
 * instead of the path from the setting to it. So each assertion here pins the **reader of the value
 * this app writes**, not merely something nearby that looks related.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULE_KEYS, liveNeedsService } from '@/lib/shipping-options';

const RATE_SHOPPING = resolve(
  process.cwd(),
  '../../apps/core/src/modules/shipping/rate-shopping.ts',
);
const REGISTRY = resolve(process.cwd(), '../../apps/core/src/modules/registry/shipping-options.ts');

const shopping = (): string => readFileSync(RATE_SHOPPING, 'utf8');

describe('the rules this app edits are the rules the core reads', () => {
  it('reads the four keys out of parseRules, so a renamed key fails here', () => {
    const source = shopping();
    expect(source).toContain('export function parseRules(rules: unknown): ShippingOptionRules {');
    for (const key of RULE_KEYS) {
      expect(source, `${key} is no longer read by parseRules`).toContain(`r.${key}`);
    }
    // And nothing else: a fifth key would be a rule this app silently fails to offer.
    const body = source.slice(
      source.indexOf('export function parseRules'),
      source.indexOf('function nonNegativeInt'),
    );
    const read = [...body.matchAll(/\br\.([a-z_]+)\b/g)].map((match) => match[1]);
    expect([...new Set(read)].sort()).toEqual([...RULE_KEYS].sort());
  });

  it('pins that live is the literal true, which is why a checkbox is the only honest input', () => {
    expect(shopping()).toContain('live: r.live === true,');
  });

  it('pins that the core IGNORES a bad number, which is why the form refuses one', () => {
    // If this ever starts refusing instead, the form's own message can go — until then, a value
    // the core drops must never reach it, or the merchant sets a rule that does nothing.
    expect(shopping()).toContain(
      "return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;",
    );
  });

  it('pins that live pricing does nothing without a service', () => {
    const source = shopping();
    // Both the decision to shop at all and the per-option price require the service.
    expect(source).toContain(
      'const wantsLive = offered.some((row) => parseRules(row.rules).live && row.service);',
    );
    expect(source).toContain('if (rules.live && row.service && rates) {');
    // …which is exactly what this refusal is for.
    expect(liveNeedsService({ service: null, rules: { live: true } })).toBe(true);
    expect(liveNeedsService({ service: '  ', rules: { live: true } })).toBe(true);
    expect(liveNeedsService({ service: 'UPSGround', rules: { live: true } })).toBe(false);
    expect(liveNeedsService({ service: null, rules: {} })).toBe(false);
  });

  it('pins that a free-over threshold beats a live rate, as the hint says', () => {
    const source = shopping();
    const priceOf = source.indexOf('function priceOf(');
    const live = source.indexOf('if (rules.live && row.service && rates) {', priceOf);
    const free = source.indexOf('rules.freeOverSubtotalMinor !== null', priceOf);
    expect(live).toBeGreaterThan(-1);
    // Applied AFTER the carrier rate is taken, so it overrides it.
    expect(free).toBeGreaterThan(live);
  });

  it('pins that a cart only ever sees options in its own currency', () => {
    // Which is what makes "in this option's currency" an unambiguous thing for the card to say —
    // unlike `support_refund_limit_minor`, which is compared with no currency at all (#969).
    expect(shopping()).toContain('AND is_active AND currency = $2');
  });

  it('pins that the rules column is REPLACED, which is why a patch merges first', () => {
    expect(readFileSync(REGISTRY, 'utf8')).toContain(
      'rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END,',
    );
  });
});
