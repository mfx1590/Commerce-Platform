/**
 * The kit's palette contrast, measured from `defaultTokens` itself (the same check the admin got in
 * #1034, after its axe gate found an AA failure a comment had called measured).
 *
 * The starter and every brand that does not override a colour render these values, so a failing
 * pair here is a failing pair in every one of them. Brands that DO override (A, B) measure their own
 * palette in their own suites.
 *
 * No 10% washes are measured, unlike the admin: the colours are bare `var(--ui-color-*)` values, and
 * Tailwind emits NOTHING for an `/opacity` modifier on them (`bg-foreground/50` compiled to no rule
 * at all, so the dialog had no scrim). The second describe keeps that pattern out of the source.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultTokens, type ColorTokens } from '../src/tokens.js';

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

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const color = defaultTokens.color;

/** Every surface the kit and the starter paint plain text on. */
const SURFACES = ['background', 'card', 'muted'] as const satisfies readonly (keyof ColorTokens)[];

/** Every token used as a text colour on those surfaces. */
const TEXT_TONES = [
  'foreground',
  'mutedForeground',
  'cardForeground',
  'primary',
  'destructive',
  'success',
] as const satisfies readonly (keyof ColorTokens)[];

/**
 * Fills that carry their own text. `secondary` and `accent` are fills, not text surfaces: a brand
 * sets them to a strong colour (brand A: sage, clay) and only their `-foreground` sits on them.
 */
const FILLS = [
  ['primaryForeground', 'primary'],
  ['secondaryForeground', 'secondary'],
  ['accentForeground', 'accent'],
  ['destructiveForeground', 'destructive'],
  ['successForeground', 'success'],
] as const satisfies readonly (readonly [keyof ColorTokens, keyof ColorTokens])[];

/** WCAG 1.4.3 AA for body text (most kit text is 14px or smaller: no large-text allowance). */
const AA = 4.5;
/** WCAG 1.4.11: the edge of a form field is a user-interface component. */
const NON_TEXT = 3;

describe('the kit palette passes AA where it paints text', () => {
  for (const tone of TEXT_TONES) {
    for (const surface of SURFACES) {
      it(`${tone} on ${surface}`, () => {
        expect(contrast(color[tone], color[surface])).toBeGreaterThanOrEqual(AA);
      });
    }
  }

  for (const [text, fill] of FILLS) {
    it(`${text} on its own fill, ${fill}`, () => {
      expect(contrast(color[text], color[fill])).toBeGreaterThanOrEqual(AA);
    });
  }

  for (const surface of SURFACES) {
    it(`a form field's edge (input) is 3:1 on ${surface}`, () => {
      expect(contrast(color.input, color[surface])).toBeGreaterThanOrEqual(NON_TEXT);
    });
  }

  it('input is the lightest such grey: the measured numbers in the PR are the real ones', () => {
    expect(color.input).toBe('#878e99');
    expect(contrast(color.input, color.background).toFixed(2)).toBe('3.30');
    expect(contrast(color.input, color.muted).toFixed(2)).toBe('3.03');
  });
});

// ------------------------------------------------------------------------ /opacity on kit colours

const KIT_COLOURS = Object.keys(defaultTokens.color).map((name) =>
  name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase(),
);
const OPACITY_MODIFIER = new RegExp(
  String.raw`\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|placeholder|decoration|shadow|accent|caret)-(?:${KIT_COLOURS.join('|')})/\d+\b`,
  'g',
);

/**
 * Known offenders in files this window does not own, each until its REQUEST lands. Allowed, not
 * required: the fixing PR deletes its lines here (#1035 asks for exactly that).
 */
const ALLOWED_OPACITY_MODIFIERS: Record<string, string> = {
  'apps/storefronts/brand-a/src/components/hero-loop.tsx': '2026-12-22, REQUEST #1035',
  'apps/storefronts/brand-b/src/components/hero-loop.tsx': '2026-12-22, REQUEST #1035',
  'apps/storefronts/brand-c/src/components/hero-loop.tsx': '2026-12-22, REQUEST #1035',
  'apps/storefronts/brand-d/src/components/hero-loop.tsx': '2026-12-22, REQUEST #1035',
};

describe('no kit colour carries an /opacity modifier (Tailwind emits nothing for one)', () => {
  const repo = resolve(process.cwd(), '../..');
  const files = globSync(
    [
      'packages/ui/src/**/*.{ts,tsx}',
      'apps/storefront-starter/src/**/*.{ts,tsx}',
      'apps/storefronts/*/src/**/*.{ts,tsx}',
    ],
    { cwd: repo },
  ).map((file) => file.replaceAll('\\', '/'));

  it('reads the kit, the starter and every brand', () => {
    for (const root of ['packages/ui/', 'apps/storefront-starter/', 'apps/storefronts/brand-a/']) {
      expect(
        files.some((file) => file.startsWith(root)),
        root,
      ).toBe(true);
    }
  });

  it('finds none outside the dated exceptions', () => {
    const offenders = files.flatMap((file) =>
      file in ALLOWED_OPACITY_MODIFIERS
        ? []
        : [...readFileSync(resolve(repo, file), 'utf8').matchAll(OPACITY_MODIFIER)].map(
            (match) => `${file}: ${match[0]}`,
          ),
    );
    expect(offenders).toEqual([]);
  });

  it('the pattern catches what it is for', () => {
    expect('rounded bg-background/80 px-3'.match(OPACITY_MODIFIER)).toEqual(['bg-background/80']);
    expect('bg-muted-foreground/20'.match(OPACITY_MODIFIER)).toEqual(['bg-muted-foreground/20']);
    expect('bg-foreground opacity-50 w-1/2'.match(OPACITY_MODIFIER)).toBeNull();
  });
});
