/**
 * @vitest-environment jsdom
 *
 * The kit's colours are bare `var(--ui-color-*)` values, and Tailwind 3 emits NOTHING for an
 * `/opacity` modifier on them. So `bg-foreground/50` gave the Dialog no scrim at all, and
 * `bg-background/80` left the hero video's pause button with no background (#1035). A class-name
 * test cannot see that: this one compiles the starter's real Tailwind config over the real sources,
 * loads the CSS into the document and reads the computed styles.
 */
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { resolve } from 'node:path';
import { cssVarName, defaultTokens, Dialog } from '@platform/ui';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { beforeAll, describe, expect, it } from 'vitest';
import config from '../tailwind.config';

const SOURCES = [
  resolve(process.cwd(), '../../packages/ui/src/components/dialog.tsx'),
  resolve(process.cwd(), 'src/components/hero-loop.tsx'),
];

let css = '';

beforeAll(async () => {
  const result = await postcss([
    tailwind({
      ...config,
      content: SOURCES.map((file) => ({ raw: readFileSync(file, 'utf8'), extension: 'tsx' })),
      corePlugins: { preflight: false },
    }),
  ]).process('@tailwind utilities;', { from: undefined });
  css = result.css;
  const style = document.createElement('style');
  // jsdom does not resolve var(): put in the kit's values, as ThemeProvider does at runtime.
  const values = new Map(
    Object.entries(defaultTokens.color).map(([name, value]) => [cssVarName('color', name), value]),
  );
  style.textContent = css.replace(
    /var\((--ui-color-[a-z-]+)\)/g,
    (all, name: string) => values.get(name) ?? all,
  );
  document.head.append(style);
});

describe('the classes the kit relies on compile to real CSS', () => {
  it('the backdrop and the hero button get a background', () => {
    expect(css).toMatch(/\.bg-foreground\s*\{\s*background-color:\s*var\(--ui-color-foreground\)/);
    expect(css).toMatch(/\.opacity-50\s*\{\s*opacity:\s*0\.5/);
    expect(css).toMatch(/\.bg-background\s*\{\s*background-color:\s*var\(--ui-color-background\)/);
    // What the sources used to say generates nothing — the reason this test exists.
    expect(css).not.toMatch(/bg-foreground\\\/50|bg-background\\\/80/);
  });

  it('the dialog backdrop is a faded layer with a background; the panel is not faded', () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    act(() =>
      root.render(
        createElement(Dialog, {
          open: true,
          onOpenChange: () => undefined,
          title: 'Delivery address',
        }),
      ),
    );
    const backdrop = host.querySelector<HTMLElement>('[data-testid="dialog-overlay"]')!;
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(backdrop).not.toBeNull();
    expect(panel).not.toBeNull();

    // The kit's foreground, #0b0d12.
    expect(getComputedStyle(backdrop).backgroundColor).toBe('rgb(11, 13, 18)');
    expect(getComputedStyle(backdrop).opacity).toBe('0.5');
    // The panel is a sibling of the backdrop, never inside it, and nothing above it is faded.
    expect(backdrop.contains(panel)).toBe(false);
    for (let node: HTMLElement | null = panel; node !== null; node = node.parentElement) {
      expect(['', '1'], node.tagName).toContain(getComputedStyle(node).opacity);
    }
    act(() => root.unmount());
  });
});
