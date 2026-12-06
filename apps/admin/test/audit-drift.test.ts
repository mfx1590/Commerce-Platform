/**
 * The audit filter's two lists against the code that writes the log, and the workaround against the contract.
 * Reads source as text: the admin can't import the core.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUDITED_ACTIONS } from '@/lib/audit/actions';
import { AUDITED_ENTITY_TYPES } from '@/lib/audit/query';

const ROOT = resolve(__dirname, '../../..');

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    const path = join(directory, item.name);
    if (item.isDirectory()) return item.name === 'test' ? [] : sources(path);
    return item.name.endsWith('.ts') && !item.name.endsWith('.test.ts')
      ? [readFileSync(path, 'utf8')]
      : [];
  });
}

const WRITERS = [
  ...sources(join(ROOT, 'apps/core/src')),
  ...sources(join(ROOT, 'packages/auth-sdk/src')),
].map((text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));

/** Every `a.b` literal between an `action:` / `action =` and the comma or semicolon that ends it. */
function actionsWritten(): string[] {
  const found = new Set<string>();
  for (const text of WRITERS) {
    for (const [, value] of text.matchAll(/\baction\s*[:=]([^,;]*)/g)) {
      for (const [, name] of value!.matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)) found.add(name!);
    }
  }
  return [...found].sort();
}

describe('the lists the filter offers', () => {
  it('every action the platform records, and no other', () => {
    const written = actionsWritten();
    expect(written.length).toBeGreaterThan(50);
    expect(Object.keys(AUDITED_ACTIONS).sort()).toEqual(written);
  });

  it('every entity type the platform records, and no other', () => {
    const written = new Set<string>();
    for (const text of WRITERS) {
      for (const [, type] of text.matchAll(/\bentityType:\s*'([a-z_]+)'/g)) written.add(type!);
    }
    expect([...AUDITED_ENTITY_TYPES].sort()).toEqual([...written].sort());
  });

  it('each action is paired with an entity type from that list', () => {
    for (const type of Object.values(AUDITED_ACTIONS)) {
      if (type !== null) expect(AUDITED_ENTITY_TYPES).toContain(type);
    }
  });

  it('where one writer names both, the pairing is the writer’s', () => {
    let pairs = 0;
    for (const text of WRITERS) {
      for (const [, action, type] of text.matchAll(
        /\baction:\s*'([a-z_.]+)',\s*entityType:\s*'([a-z_]+)'/g,
      )) {
        expect([action, AUDITED_ACTIONS[action!]]).toEqual([action, type]);
        pairs += 1;
      }
    }
    expect(pairs).toBeGreaterThan(40);
  });
});

describe('what the contract does not have yet', () => {
  it('GAP #1001: listAuditLog has no action or actor_type. When this fails, delete search.ts', () => {
    const yaml = readFileSync(join(ROOT, 'packages/contracts/openapi/admin-api.yaml'), 'utf8');
    const start = yaml.indexOf('\n  /admin/audit-log:');
    const parameters = yaml.slice(start, yaml.indexOf('responses:', start));
    // A parameter written in place or by `$ref`: both kinds count.
    const names = [
      ...parameters.matchAll(/name: ([a-z_]+)|\$ref: '#\/components\/parameters\/(\w+)'/g),
    ].map(([, name, ref]) => name ?? `$ref ${ref}`);
    expect(names).toEqual([
      'store_id',
      'entity_type',
      'entity_id',
      'actor_id',
      'from',
      'to',
      'sort',
      '$ref Order',
      '$ref Page',
      '$ref Limit',
    ]);
  });
});
