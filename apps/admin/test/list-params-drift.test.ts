/**
 * Every admin list against its operation in `admin-api.yaml` (#870 item 2): the columns it may sort by, the
 * filters it may send, and what each filter may hold. A parameter written in place or by `$ref` both count.
 * And every list goes through the checks: a parser call without them, or a bulk "all matching" without the
 * rules, fails a source check here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import type { FilterRule, FilterRules } from '@/lib/table/filter-rules';
import {
  PRODUCT_FILTER_KEYS,
  PRODUCT_FILTER_RULES,
  PRODUCTS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/catalog/products-table.config';
import {
  CUSTOMER_FILTER_KEYS,
  CUSTOMER_FILTER_RULES,
  CUSTOMERS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/customers/customers-table.config';
import {
  ORDER_FILTER_KEYS,
  ORDER_FILTER_RULES,
  ORDERS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/orders/orders-table.config';
import {
  PROMOTION_FILTER_KEYS,
  PROMOTION_FILTER_RULES,
  PROMOTIONS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/promotions/promotions-table.config';
import {
  CAMPAIGN_FILTER_KEYS,
  CAMPAIGN_FILTER_RULES,
  CAMPAIGNS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/marketing/campaigns/campaigns-table.config';
import {
  FEED_FILTER_KEYS,
  FEED_FILTER_RULES,
} from '@/app/(store)/[storeId]/marketing/feeds/feeds-table.config';
import {
  SEGMENT_FILTER_KEYS,
  SEGMENT_FILTER_RULES,
  SEGMENTS_SORTABLE_COLUMNS,
} from '@/app/(store)/[storeId]/marketing/segments/segments-table.config';
import {
  STORES_FILTER_RULES,
  STORES_SORTABLE_COLUMNS,
} from '@/app/(hq)/stores/stores-table.config';
import {
  USER_FILTER_KEYS,
  USER_FILTER_RULES,
  USERS_SORTABLE_COLUMNS,
} from '@/app/(hq)/roles/users-table.config';
import {
  STOCK_ITEM_FILTER_KEYS,
  STOCK_ITEM_FILTER_RULES,
} from '@/app/(hq)/warehouse/stock-items.config';

import {
  INVENTORY_FILTER_RULES,
  INVENTORY_SORTS,
} from '@/app/(store)/[storeId]/inventory/inventory.config';
import { PICK_LIST_FILTER_RULES } from '@/app/(store)/[storeId]/orders/pick-lists/pick-lists.config';
import {
  CYCLE_COUNT_FILTER_RULES,
  STOCK_MOVEMENT_FILTER_RULES,
  STOCK_RESERVATION_FILTER_RULES,
} from '@/app/(hq)/warehouse/stock-items.config';
import {
  JOURNAL_FILTER_KEYS,
  JOURNAL_FILTER_RULES,
  PAYOUT_FILTER_KEYS,
  PAYOUT_FILTER_RULES,
} from '@/lib/finance';

interface Schema {
  type?: string;
  format?: string;
  enum?: string[];
}
interface Parameter {
  name: string;
  in: string;
  schema?: Schema;
  $ref?: string;
}
type Operation = { operationId?: string; parameters?: Parameter[] };

type Spec = {
  paths: Record<string, Record<string, Operation> & { parameters?: Parameter[] }>;
  components: { parameters: Record<string, Parameter> };
};
const specOf = (file: string) =>
  load(
    readFileSync(resolve(process.cwd(), '../../packages/contracts/openapi', file), 'utf8'),
  ) as Spec;
const SPECS = { admin: specOf('admin-api.yaml'), accounting: specOf('accounting.yaml') };

/** An operation's query parameters, `$ref`s resolved, the path's own parameters included. */
function queryOf(operationId: string, api: keyof typeof SPECS = 'admin'): Parameter[] {
  const spec = SPECS[api];
  for (const item of Object.values(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (method === 'parameters' || (op as Operation).operationId !== operationId) continue;
      return [...(item.parameters ?? []), ...((op as Operation).parameters ?? [])]
        .map((p) =>
          p.$ref === undefined ? p : spec.components.parameters[p.$ref.split('/').pop()!]!,
        )
        .filter((p) => p.in === 'query');
    }
  }
  throw new Error(`${operationId} is not in the ${api} spec`);
}

/** The rule a contract parameter calls for. */
function ruleFor(schema: Schema = {}): FilterRule {
  if (schema.enum !== undefined) return { kind: 'enum', values: schema.enum };
  if (schema.format === 'uuid') return { kind: 'uuid' };
  if (schema.format === 'date-time') return { kind: 'date-time' };
  if (schema.format === 'date') return { kind: 'date' };
  if (schema.type === 'integer') return { kind: 'integer' };
  if (schema.type === 'boolean') return { kind: 'boolean' };
  if (schema.type === 'string' && schema.format === undefined) return { kind: 'text' };
  throw new Error(`no rule for ${JSON.stringify(schema)}`);
}

const PAGING = ['page', 'limit', 'sort', 'order'];

/** One row per admin list: its operation, the columns it sorts by, its filter keys and their rules. */
const LISTS: {
  operationId: string;
  sortable: readonly string[];
  keys: readonly string[];
  rules: FilterRules;
  /** Which spec: the Admin API unless said. */
  api?: 'admin' | 'accounting';
  /** Parameters the page never takes from the address, with why. */
  notOffered?: readonly string[];
}[] = [
  {
    operationId: 'listProducts',
    sortable: PRODUCTS_SORTABLE_COLUMNS,
    keys: PRODUCT_FILTER_KEYS,
    rules: PRODUCT_FILTER_RULES,
  },
  {
    operationId: 'listCustomers',
    sortable: CUSTOMERS_SORTABLE_COLUMNS,
    keys: CUSTOMER_FILTER_KEYS,
    rules: CUSTOMER_FILTER_RULES,
  },
  {
    operationId: 'listOrders',
    sortable: ORDERS_SORTABLE_COLUMNS,
    keys: ORDER_FILTER_KEYS,
    rules: ORDER_FILTER_RULES,
  },
  {
    operationId: 'listPromotions',
    sortable: PROMOTIONS_SORTABLE_COLUMNS,
    keys: PROMOTION_FILTER_KEYS,
    rules: PROMOTION_FILTER_RULES,
  },
  {
    operationId: 'listCampaigns',
    sortable: CAMPAIGNS_SORTABLE_COLUMNS,
    keys: CAMPAIGN_FILTER_KEYS,
    rules: CAMPAIGN_FILTER_RULES,
  },
  { operationId: 'listFeeds', sortable: [], keys: FEED_FILTER_KEYS, rules: FEED_FILTER_RULES },
  {
    operationId: 'listSegments',
    sortable: SEGMENTS_SORTABLE_COLUMNS,
    keys: SEGMENT_FILTER_KEYS,
    rules: SEGMENT_FILTER_RULES,
  },
  {
    operationId: 'listStores',
    sortable: STORES_SORTABLE_COLUMNS,
    keys: [],
    rules: STORES_FILTER_RULES,
  },
  {
    operationId: 'listUsers',
    sortable: USERS_SORTABLE_COLUMNS,
    keys: USER_FILTER_KEYS,
    rules: USER_FILTER_RULES,
  },
  {
    operationId: 'listStockItems',
    sortable: [],
    keys: STOCK_ITEM_FILTER_KEYS,
    rules: STOCK_ITEM_FILTER_RULES,
  },
  // The templates page passes these inline: no sort, no filters.
  { operationId: 'listSegmentTemplates', sortable: [], keys: [], rules: {} },
  {
    operationId: 'listInventoryLevels',
    sortable: INVENTORY_SORTS,
    keys: Object.keys(INVENTORY_FILTER_RULES),
    rules: INVENTORY_FILTER_RULES,
    // `store_id` is the page's own store; `variant_id` is not offered.
    notOffered: ['store_id', 'variant_id'],
  },
  {
    operationId: 'listPickLists',
    sortable: [],
    keys: Object.keys(PICK_LIST_FILTER_RULES),
    rules: PICK_LIST_FILTER_RULES,
  },
  {
    operationId: 'listStockItemMovements',
    sortable: [],
    keys: Object.keys(STOCK_MOVEMENT_FILTER_RULES),
    rules: STOCK_MOVEMENT_FILTER_RULES,
  },
  {
    operationId: 'listStockItemReservations',
    sortable: [],
    keys: Object.keys(STOCK_RESERVATION_FILTER_RULES),
    rules: STOCK_RESERVATION_FILTER_RULES,
  },
  {
    operationId: 'listCycleCounts',
    sortable: [],
    keys: Object.keys(CYCLE_COUNT_FILTER_RULES),
    rules: CYCLE_COUNT_FILTER_RULES,
  },
  {
    operationId: 'listJournalLines',
    api: 'accounting',
    sortable: [],
    keys: JOURNAL_FILTER_KEYS,
    rules: JOURNAL_FILTER_RULES,
  },
  {
    operationId: 'listPayouts',
    api: 'accounting',
    sortable: [],
    keys: PAYOUT_FILTER_KEYS,
    rules: PAYOUT_FILTER_RULES,
  },
];

describe.each(LISTS)(
  '$operationId',
  ({ operationId, sortable, keys, rules, api, notOffered = [] }) => {
    const query = queryOf(operationId, api).filter((p) => !notOffered.includes(p.name));

    it('sorts by exactly the columns the operation sorts by (none, when it has no sort)', () => {
      const sort = query.find((p) => p.name === 'sort');
      expect([...sortable].sort()).toEqual([...(sort?.schema?.enum ?? [])].sort());
    });

    it('filters by exactly the operation’s filters, each with the rule its type calls for', () => {
      const filters = query.filter((p) => !PAGING.includes(p.name));
      expect([...keys].sort()).toEqual(filters.map((p) => p.name).sort());
      expect(Object.keys(rules).sort()).toEqual([...keys].sort());
      for (const parameter of filters) {
        expect([parameter.name, rules[parameter.name]]).toEqual([
          parameter.name,
          ruleFor(parameter.schema),
        ]);
      }
    });
  },
);

describe('every list goes through the checks', () => {
  const SRC = resolve(process.cwd(), 'src');
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((name) => name.replace(/\\/g, '/'))
    .filter((name) => /\.tsx?$/.test(name) && name !== 'lib/table/query-state.ts');
  const read = (name: string) => readFileSync(join(SRC, name), 'utf8');

  /** The argument list of every call to `name`, balanced on brackets. */
  function argumentsOf(text: string, name: string): string[] {
    const found: string[] = [];
    for (let at = text.indexOf(`${name}(`); at !== -1; at = text.indexOf(`${name}(`, at + 1)) {
      let depth = 0;
      for (let i = at + name.length; i < text.length; i += 1) {
        if ('([{'.includes(text[i]!)) depth += 1;
        if (')]}'.includes(text[i]!)) depth -= 1;
        if (depth === 0) {
          found.push(text.slice(at + name.length + 1, i));
          break;
        }
      }
    }
    return found;
  }
  const topLevelCommas = (args: string) => {
    let depth = 0;
    let commas = 0;
    for (const char of args.replace(/,\s*$/, '')) {
      if ('([{'.includes(char)) depth += 1;
      else if (')]}'.includes(char)) depth -= 1;
      else if (char === ',' && depth === 0) commas += 1;
    }
    return commas;
  };

  it('every page that parses a list reads it through readUnlessInvalid (nothing read while a filter is refused)', () => {
    const pages = files.filter(
      (file) => file.endsWith('/page.tsx') && read(file).includes('parseTableQuery('),
    );
    expect(pages.length).toBeGreaterThanOrEqual(10);
    for (const file of pages)
      expect([file, read(file).includes('readUnlessInvalid(')]).toEqual([file, true]);
    // The pages that check their own filters (Finance included, #1040 re-review nit) check them and show the
    // refusal. A string search proves little on its own: `list-refusal-controls.test.tsx` renders every one of
    // these lists with a bad and a repeated value for EACH rule and asserts that nothing is read.
    for (const [file, check] of [
      ['app/(hq)/warehouse/page.tsx', 'checkFilters('],
      ['app/(store)/[storeId]/inventory/page.tsx', 'checkFilters('],
      ['app/(store)/[storeId]/orders/pick-lists/page.tsx', 'checkFilters('],
      ['app/(hq)/finance/page.tsx', 'view.invalid'],
    ] as const) {
      const source = read(file);
      expect([
        file,
        source.includes(check),
        source.includes('InvalidFiltersPanel') || source.includes('readUnlessInvalid('),
      ]).toEqual([file, true, true]);
    }
  });

  it('every parseTableQuery call passes the sortable columns AND the filter rules', () => {
    const calls = files.flatMap((file) =>
      argumentsOf(read(file), 'parseTableQuery').map((args) => [file, topLevelCommas(args) + 1]),
    );
    expect(calls.length).toBeGreaterThanOrEqual(11);
    for (const [file, count] of calls) expect([file, count]).toEqual([file, 5]);
  });

  it('every bulk action on an API list passes its filter rules', () => {
    // Each call, up to its `perRow`: its own options, or an options object it spreads (bulk-catalog shares one).
    const hasRules = (text: string, call: string) =>
      /\n\s*filterRules:/.test(call) ||
      [...call.matchAll(/\.\.\.(\w+)/g)].some(([, name]) =>
        new RegExp(`const ${name}\\b[^;]*?\\n\\s*filterRules:`, 's').test(text),
      );
    const calls = files.flatMap((file) => {
      const text = read(file);
      return text
        .split('runStoreBulkAction<')
        .slice(1)
        .map((rest) => [file, hasRules(text, rest.slice(0, rest.indexOf('perRow')))] as const);
    });
    expect(calls.length).toBeGreaterThanOrEqual(8);
    for (const [file, has] of calls) {
      // The merchandising rules are filtered in memory: the API has no filters to send (#991).
      if (file === 'app/actions/merchandising.ts') continue;
      // Where the function is defined, not called.
      if (file === 'lib/table/bulk-server.ts') continue;
      expect([file, has]).toEqual([file, true]);
    }
  });
});
