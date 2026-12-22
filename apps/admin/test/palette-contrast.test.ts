/**
 * The admin palette's contrast, measured from `globals.css` itself (#995).
 *
 * This exists because the axe gate found a real AA failure that a comment claimed was fine:
 * `critical on surface 4.8:1` was true of plain text on `surface` and of nothing else. A `Badge`
 * paints `bg-danger/10` behind its own text, so the background is a **wash of the tone over the
 * surface** — and on `surface-2` the old colour did not even pass as plain text. One number,
 * measured against one of six backgrounds, stood in for a matrix.
 *
 * So this checks the matrix: every tone the app renders text in, against every surface it paints,
 * plain **and** under a 10% wash of itself. It runs in milliseconds and needs no browser, which is
 * the point — `e2e/a11y.spec.ts` proves the pages render the palette correctly, this proves the
 * palette is sound before anything renders. Brand A's suite makes the same pair for the same
 * reason (`apps/storefronts/brand-a/test/brand-theme.test.ts`).
 *
 * The tokens are read from the stylesheet rather than copied here: a test holding its own copy of
 * the colours would go green while the app shipped different ones.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css);
  if (match?.[1] === undefined) throw new Error(`--color-${name} is not declared in globals.css`);
  return match[1];
}

type Rgb = readonly [number, number, number];

function rgb(hex: string): Rgb {
  const n = hex.replace('#', '');
  return [0, 2, 4].map((i) => Number.parseInt(n.slice(i, i + 2), 16)) as unknown as Rgb;
}

/** WCAG 2.x relative luminance. */
function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** What a 10% tint of `tone` over `surface` actually renders as — what `bg-danger/10` paints. */
function wash(tone: Rgb, surface: Rgb, alpha = 0.1): Rgb {
  return tone.map((channel, i) => alpha * channel + (1 - alpha) * surface[i]!) as unknown as Rgb;
}

/** Every background the app paints text on. */
const SURFACES = ['canvas', 'surface', 'surface-2'] as const;

/**
 * Every token used for TEXT. `gold` is deliberately absent: the brief forbids it for text (not for
 * contrast reasons), which the test below pins so the exemption cannot become a loophole.
 */
const TEXT_TONES = ['ink', 'muted', 'accent', 'danger', 'warning', 'success'] as const;

/** WCAG AA for body text; the badges are 12px, so the large-text 3:1 allowance never applies. */
const AA = 4.5;

describe('the admin palette passes AA on every surface it paints', () => {
  for (const tone of TEXT_TONES) {
    for (const surface of SURFACES) {
      it(`${tone} on ${surface}, plain and under its own 10% wash`, () => {
        const fg = rgb(token(tone));
        const bg = rgb(token(surface));
        expect(contrast(fg, bg), `${tone} on ${surface}`).toBeGreaterThanOrEqual(AA);
        // The badge case the axe gate caught: the tone's own tint sits between the text and the
        // surface, and it is the blend that has to pass, not the surface.
        expect(
          contrast(fg, wash(fg, bg)),
          `${tone} on a 10% ${tone} wash over ${surface}`,
        ).toBeGreaterThanOrEqual(AA);
      });
    }
  }

  it('gold is never used for text, which is why it is not in the matrix', () => {
    // The brief's rule, and the reason this file does not measure gold. A `text-gold` somewhere in
    // the app would make the rule a lie and this suite a false comfort, so the rule is checked
    // rather than trusted: every component source, searched for the utility.
    const sources = globSync('src/**/*.{ts,tsx,css}', { cwd: process.cwd() });
    expect(sources.length).toBeGreaterThan(100);
    const offenders = sources.filter((file) =>
      /\btext-gold\b/.test(readFileSync(resolve(process.cwd(), file), 'utf8')),
    );
    expect(offenders, 'files using text-gold').toEqual([]);
    expect([...TEXT_TONES]).not.toContain('gold');
  });
});
