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
 * HQ › BI v2 is **window 12's** (`docs/ownership.md`): three of its tables carry the same raw
 * wrapper and the same keyboard gap. Not fixed here, because this window does not write that
 * directory — filed for them instead, with this component to use. The exemption is listed by exact
 * path rather than as a glob, so a NEW raw wrapper under `_v2` still fails this test. The issue is
 * **#1036** — converting those three means deleting them from this list.
 */
const FILED_ELSEWHERE = [
  'src/app/(hq)/bi/_v2/components/inventory.tsx',
  'src/app/(hq)/bi/_v2/components/overview.tsx',
  'src/app/(hq)/bi/_v2/components/products.tsx',
];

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

  it('the BI v2 exemption names the window it belongs to, so it cannot become a habit', () => {
    const self = readFileSync(resolve(process.cwd(), 'test/scroll-regions.test.ts'), 'utf8');
    expect(self).toContain("window 12's");
    expect(self).toContain('docs/ownership.md');
    // The issue that removes the exemption is named here, so an entry cannot outlive its ticket.
    expect(self).toContain('#1036');
    // Exempt by exact path: a new file under `_v2` is not covered by these three.
    expect(FILED_ELSEWHERE.every((file) => file.endsWith('.tsx'))).toBe(true);
    for (const file of FILED_ELSEWHERE) expect(sources).toContain(file);
  });
});
