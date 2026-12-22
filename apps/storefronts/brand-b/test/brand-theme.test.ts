import { describe, expect, it, vi } from 'vitest';

/**
 * `next/font/local` is a build-time construct: the webpack loader rewrites the call and the module
 * has no runtime implementation, so any unit test that reaches `tokens.ts` has to stand one in.
 */
vi.mock('next/font/local', () => ({
  default: () => ({
    className: '__mock_font',
    style: { fontFamily: '__mock_font' },
    variable: '--__mock_font',
  }),
}));

const { BRAND_PALETTE, brandTokens } = await import('@/brand/tokens');
const { defaultTokens } = await import('@platform/ui');

/**
 * Stonecrop's palette, measured (REQUEST #1035).
 *
 * Brand A has had a file like this since its own contrast work; **brand B did not, and that is why
 * its field border shipped at 1.21:1**. Window 3 found it by building the contrast matrix for the
 * kit (#1037, #1039); nothing in this app would have.
 *
 * The rule the admin's palette work arrived at applies here too: a ratio written in a comment is
 * not a measurement. These recompute from the tokens that actually ship, so a nudged hex cannot
 * quietly fall under a threshold.
 */

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(n.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** As brand A's own theme test does: `BrandTokens.color` is optional in the type. */
const color = brandTokens.color ?? {};

/**
 * Every surface this brand paints a field or a label on, **read from the tokens that ship**
 * (review of #1045). Hard-coded hexes here would be a second copy of the palette: the test would
 * keep passing while the app moved, which is the exact failure this file exists to catch.
 *
 * `card` is in the list because a field inside a card sits on that surface — and brand B does not
 * override it, so the surface it actually renders is the kit's own default. That is why the
 * effective value is the brand's override **or** `defaultTokens`, exactly as the app resolves it; a
 * test that read only `brandTokens.color` would silently skip every surface this brand inherits.
 */
const surface = (token: keyof typeof defaultTokens.color): string =>
  (color[token] as string | undefined) ?? defaultTokens.color[token];

const SURFACES = (['background', 'card', 'muted'] as const).map((token) => ({
  name: token,
  hex: surface(token),
}));

describe("Stonecrop's palette", () => {
  it('gives form fields a 3:1 boundary on every surface (WCAG 1.4.11)', () => {
    // `input` is the edge of a text field, which identifies a UI component; `border` draws
    // decorative rules and is exempt. They are different values for exactly that reason — mist is
    // fine for a rule and was never fine for a field.
    expect(color.input).not.toBe(color.border);
    for (const surface of SURFACES) {
      expect(
        contrast(color.input as string, surface.hex),
        `input on ${surface.name}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps mist for decorative rules, where 3:1 does not apply', () => {
    expect(color.border).toBe(BRAND_PALETTE.named.Mist);
  });

  it.each([
    ['body text', 'foreground', 'background', 4.5],
    ['body text on muted', 'foreground', 'muted', 4.5],
    ['label on a moss block', 'primaryForeground', 'primary', 4.5],
    ['destructive label', 'destructiveForeground', 'destructive', 4.5],
  ] as const)('clears WCAG AA for %s', (_what, fg, bg, target) => {
    expect(contrast(color[fg] as string, color[bg] as string)).toBeGreaterThanOrEqual(target);
  });

  it('publishes the exact ratios the token comments claim', () => {
    const round = (n: number) => Number(n.toFixed(2));
    // The two in `tokens.ts`'s note on `input`. A published number nothing checks rots.
    expect(round(contrast('#838887', '#f6f7f5'))).toBe(3.35);
    expect(round(contrast('#838887', '#eceeea'))).toBe(3.08);
    // And what mist actually was, so nobody restores it by habit.
    expect(round(contrast('#dfe3df', '#f6f7f5'))).toBe(1.21);
    expect(round(contrast('#dfe3df', '#eceeea'))).toBe(1.11);
  });
});
