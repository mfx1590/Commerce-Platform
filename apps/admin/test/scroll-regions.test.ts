/**
 * `overflow-x-auto` is written in exactly one component (#995).
 *
 * The accessibility gate found a sideways-scrolling table nobody could reach without a pointer, and
 * then there were thirteen more wrappers of the same shape. Fixing fourteen is worth little if the
 * fifteenth arrives next week, and a scan only covers the states it visits — so this is a source
 * test, which catches the pattern everywhere, including screens no journey opens.
 *
 * The rule: a component that needs to scroll sideways uses `<ScrollRegion label="…">`
 * (`src/components/ui/scroll-region.tsx`), which is focusable and named. Nothing else writes the
 * utility.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The component that owns the utility, and the stylesheet where Tailwind itself is imported. */
const OWNS_THE_UTILITY = ['src/components/ui/scroll-region.tsx'];

/**
 * **Empty.** HQ › BI v2's three tables were the last raw wrappers, exempt here while they waited for
 * window 12 (#1036); they are converted now, so the exemption is gone with them. A list of dated
 * exceptions is a promise to come back, and the promise is kept — which also means a raw
 * `overflow-x-auto` anywhere under `src/**`, `_v2` included, now fails this test.
 */
const FILED_ELSEWHERE: readonly string[] = [];

const sources = globSync('src/**/*.{ts,tsx}', { cwd: process.cwd() }).map((file) =>
  file.replace(/\\/g, '/'),
);

describe('sideways scrolling goes through ScrollRegion', () => {
  it('finds the component and a representative sample of the app', () => {
    // A glob that matched nothing would make every assertion below vacuously true.
    expect(sources.length).toBeGreaterThan(200);
    expect(sources).toContain('src/components/ui/scroll-region.tsx');
  });

  it('no component writes a raw overflow-x-auto', () => {
    const offenders = sources.filter((file) => {
      if (OWNS_THE_UTILITY.includes(file) || FILED_ELSEWHERE.includes(file)) return false;
      return /\boverflow-x-auto\b/.test(readFileSync(resolve(process.cwd(), file), 'utf8'));
    });
    expect(offenders, 'use <ScrollRegion label="…"> instead of a raw overflow-x-auto').toEqual([]);
  });

  it('the region is focusable and named — the two things axe asks for', () => {
    const component = readFileSync(
      resolve(process.cwd(), 'src/components/ui/scroll-region.tsx'),
      'utf8',
    );
    expect(component).toMatch(/tabIndex=\{0\}/);
    expect(component).toMatch(/role="region"/);
    expect(component).toMatch(/aria-label=\{label\}/);
    // `label` is required, not optional: a focusable region with no name is announced as nothing.
    expect(component).toMatch(/label: string;/);
  });

  it('exempts nothing at all, now that BI v2 is converted (#1036)', () => {
    expect([...FILED_ELSEWHERE]).toEqual([]);
    // The three that used to be here are real files that really use the component, which is what
    // makes the empty list a fact rather than a deletion.
    for (const file of [
      'src/app/(hq)/bi/_v2/components/inventory.tsx',
      'src/app/(hq)/bi/_v2/components/overview.tsx',
      'src/app/(hq)/bi/_v2/components/products.tsx',
    ]) {
      expect(sources).toContain(file);
      expect(readFileSync(resolve(process.cwd(), file), 'utf8')).toContain('<ScrollRegion');
    }
  });
});
