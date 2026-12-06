/**
 * What the merchandising screen claims, pinned to the code that makes it true (follow-up to #963). It
 * reads the core's source as TEXT, because importing across an app boundary is not allowed here (the same
 * trick as `store-settings-drift`). #963 told people a buried product is "Shown last" when the core hides
 * it, and that a publish reaches shoppers when nothing in the storefront reads the index.
 *
 * Some of these pin a GAP. When one of those fails, the core has been fixed: change the screen's words
 * (the issue is named in each), do not just update the test.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOOSTS_MAX,
  BURIES_MAX,
  PINS_MAX,
  QUERY_MAX,
  RULE_FIELD_KEYS,
} from '@/lib/catalog/merchandising';

const CORE = resolve(process.cwd(), '../../apps/core/src');
const read = (path: string) => readFileSync(resolve(CORE, path), 'utf8').replace(/\r\n/g, '\n');
const types = read('modules/search/merchandising-types.ts');
const service = read('modules/search/merchandising.ts');

/** The text from `start` up to the next `end`; fails loudly when the core moved it. */
function block(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`not found in the core any more: ${start}`);
  return source.slice(from, to);
}

describe('the form edits exactly what the core reads', () => {
  const lists = block(types, 'const lists = {', '} as const;');

  it('the six fields, no more and no fewer, for create and for edit', () => {
    const keys = [...lists.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]);
    expect(keys.sort()).toEqual([...RULE_FIELD_KEYS].sort());
    expect(types).toContain('properties: { ...lists },');
    expect(block(types, 'MERCHANDISING_RULE_INPUT_SCHEMA = {', '} as const;')).toContain(
      '...lists',
    );
  });

  it('the limits and the two scopes', () => {
    expect(lists).toContain(`pins: { type: 'array', maxItems: ${PINS_MAX}`);
    expect(lists).toContain(`boosts: { type: 'array', maxItems: ${BOOSTS_MAX}`);
    expect(lists).toContain(`buries: { type: 'array', maxItems: ${BURIES_MAX}`);
    expect(types).toContain("weight: { type: 'integer', minimum: 1, maximum: 100 }");
    expect(types).toContain(`minLength: 1, maxLength: ${QUERY_MAX}`);
    expect(types).toContain("type: { type: 'string', enum: ['category', 'query'] }");
  });

  it('the only overlap refused is pinned + buried; doubles are per list', () => {
    const checks = block(types, 'export function assertLists', '\n}\n');
    const refused = [...checks.matchAll(/details\['([^']+)'\] =\s*'([^']+)'/g)].map((x) =>
      x.slice(1),
    );
    expect(refused).toEqual([
      ['/pins', 'duplicate product ids'],
      ['/buries', 'duplicate product ids'],
      ['/boosts', 'duplicate product ids'],
      ['/buries', 'a pinned product cannot be buried'],
      ['/ends_at', 'must be after starts_at'],
    ]);
  });
});

describe('what the screen says about a publish', () => {
  it('a buried product is HIDDEN, not ranked last (#989)', () => {
    expect(read('modules/search/algolia-rules.ts')).toContain(
      'consequence.hide = rule.buries.map((objectID) => ({ objectID }))',
    );
  });

  it('GAP #987: a rule whose start is ahead is left out, and nothing publishes later by itself', () => {
    expect(service).toContain('const active = rules.filter((r) => isRuleActive(r, now));');
    expect(types).toContain('if (rule.starts_at && new Date(rule.starts_at) > now) return false;');
    for (const job of readdirSync(join(CORE, 'jobs'))) {
      expect(read(`jobs/${job}`), job).not.toMatch(/publishRules|merchandising/i);
    }
  });

  it('GAP #986: a publish moves updated_at past published_at, so the screen never says "changed since"', () => {
    expect(read('modules/search/repository.ts')).toContain(
      'UPDATE merchandising_rule SET published_at = $3 WHERE',
    );
    expect(
      readFileSync(
        resolve(CORE, '../../../packages/db/migrations/0130_merchandising_rule.sql'),
        'utf8',
      ),
    ).toContain('CREATE TRIGGER set_updated_at BEFORE UPDATE ON merchandising_rule');
  });

  it('GAP #985: nothing outside the search module ranks with the rules, so the storefront banner stays', () => {
    // What ranks with the rules: every export of `search/merchandising.ts` that is not the admin's CRUD.
    const relevance = [
      ...read('modules/search/merchandising.ts').matchAll(
        /^export (?:async function|function|interface|type|const) (\w+)/gm,
      ),
    ]
      .map(([, name]) => name!)
      .filter((name) => !/^(list|get|create|update|delete|publish)Rules?$/.test(name));
    expect(relevance).toContain('searchRelevance');

    const files = readdirSync(CORE, { recursive: true, encoding: 'utf8' })
      .map((name) => name.replace(/\\/g, '/'))
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => !name.startsWith('modules/search/'));
    /** What a file imports, or re-exports, from the search module: a name, `*`, or the merchandising file itself. */
    const fromSearch = (file: string) => {
      const found: string[] = [];
      for (const [, names, star, path] of read(file).matchAll(
        /(?:import|export)\s+(?:type\s+)?(?:\{([^}]*)\}|(\*)(?:\s+as\s+\w+)?)\s+from\s+'([^']+)'/g,
      )) {
        const target = resolve(CORE, dirname(file), path!).replace(/\\/g, '/');
        if (!/\/modules\/search(\/|$)/.test(target)) continue;
        if (target.endsWith('/merchandising')) found.push('search/merchandising');
        if (star !== undefined) found.push('*');
        for (const name of (names ?? '').split(',')) {
          const imported = name
            .replace(/^\s*type\s+/, '')
            .split(/\s+as\s+/)[0]!
            .trim();
          if (imported !== '') found.push(imported);
        }
      }
      return found;
    };
    // A wrapper is caught too: a file that imports the ranking under another name, or the whole module.
    const ranking = files
      .map((file) => [
        file,
        fromSearch(file).filter(
          (name) => relevance.includes(name) || name === '*' || name === 'search/merchandising',
        ),
      ])
      .filter(([, names]) => names!.length > 0);
    expect(
      ranking,
      'The store list uses the rules now: remove the banner (STOREFRONT_GAP_ISSUE) and this test.',
    ).toEqual([]);
    // The store routes and the catalog read model take nothing at all from the search module.
    for (const file of ['http/store-routes.ts', 'modules/catalog/read-model.ts']) {
      expect([file, fromSearch(file)]).toEqual([file, []]);
    }
    expect(read('http/store-routes.ts')).toContain('await listStoreProducts(');
  });
});
