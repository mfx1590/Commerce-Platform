// The support server end to end on a throwaway database: the 401 / 403 / 200 matrix #556 asks for, the
// webhook route, and the PII rules.
//
// The Admin API is a fake reader here. What it stands in for is the Prism mock the contract is developed
// against; what matters for these tests is which calls are made, with WHOSE authorization header, and that no
// call is made at all when a gate refuses.

import { createOrganizationClient, SEED_IDS, seed, type ScopedClient } from '@platform/db';

type Schemas = components['schemas'];
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { components } from '@platform/contracts/admin';
import type { SupportReader } from './admin-api.js';
import { createAgentAuth, type PermissionChecker } from './auth.js';
import type { DraftVariables } from './draft-context.js';
import { createChatwootReceiver, signBody } from './chatwoot.js';
import { createSupportServer, type SupportLogLine } from './server.js';

const ORG = SEED_IDS.organization;
const STORE_A = SEED_IDS.stores.brandA;
const CUSTOMER = '77777777-7777-4777-8777-777777777777';
const ORDER = '11111111-1111-4111-8111-111111111111';
const SECRET = 'chatwoot-webhook-secret-words-only';
const AGENT_TOKEN = 'Bearer dev:seed-support';
const NOW = Date.parse('2026-10-23T12:00:00.000Z');

let db: TestDatabase;
let hq: ScopedClient;
let server: Server;
let base: string;
let calls: { what: string; authorization: string }[];
let allow: boolean;
let fgaThrows: boolean;
let lines: SupportLogLine[];

// Fixtures typed from the CONTRACT, so an Admin API drift breaks this file at compile time (#573 review).
const customer: Schemas['Customer'] = {
  id: CUSTOMER,
  identity_id: null,
  email: 'ada@example.test',
  first_name: 'Ada',
  last_name: 'Lovelace',
  phone: null,
  customer_group_id: null,
  status: 'registered',
  consent: {},
  created_at: '2026-10-01T10:00:00.000Z',
};

const summary: Schemas['OrderSummary'] = {
  id: ORDER,
  display_id: 1001,
  email: 'ada@example.test',
  customer_id: CUSTOMER,
  status: 'completed',
  payment_status: 'captured',
  fulfillment_status: 'fulfilled',
  // Money, and the only currency a summary carries.
  total: { amount_minor: 10994, currency: 'EUR' },
  placed_at: '2026-10-05T10:00:00.000Z',
};

const address: Schemas['Address'] = {
  first_name: 'Ada',
  last_name: 'Lovelace',
  line1: '12 Example Street',
  city: 'Berlin',
  postal_code: '10115',
  country: 'DE',
};

const detail: Schemas['Order'] = {
  ...summary,
  sales_channel_id: '88888888-8888-4888-8888-888888888888',
  currency: 'EUR',
  locale: 'en-GB',
  items: [],
  shipping_address: address,
  billing_address: address,
  shipping_method: {
    code: 'standard',
    name: 'Standard',
    carrier: 'dhl',
    price: { amount_minor: 499, currency: 'EUR' },
  },
  promotion_codes: [],
  totals: {
    subtotal: { amount_minor: 9000, currency: 'EUR' },
    discount: { amount_minor: 0, currency: 'EUR' },
    shipping: { amount_minor: 499, currency: 'EUR' },
    tax: { amount_minor: 1495, currency: 'EUR' },
    total: { amount_minor: 10994, currency: 'EUR' },
  },
  payments: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      provider: 'stripe',
      provider_payment_id: 'pi-alpha',
      amount: { amount_minor: 10994, currency: 'EUR' },
      status: 'captured',
      fee_minor: 250,
      captured_at: '2026-10-05T10:05:00.000Z',
    },
  ],
  refunds: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      order_id: ORDER,
      payment_id: '22222222-2222-4222-8222-222222222222',
      return_id: null,
      amount: { amount_minor: 2500, currency: 'EUR' },
      reason: 'return',
      status: 'succeeded',
      provider_refund_id: 're-alpha',
      created_at: '2026-10-06T10:00:00.000Z',
    },
  ],
  shipments: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      order_id: ORDER,
      warehouse_id: '00000000-0000-4000-8000-000000000021',
      carrier: 'dhl',
      service: 'standard',
      tracking_number: 'TRACK-ALPHA-WORDS',
      tracking_url: null,
      label_url: null,
      cost: { amount_minor: 499, currency: 'EUR' },
      status: 'delivered',
      items: [],
      shipped_at: '2026-10-06T08:00:00.000Z',
      delivered_at: '2026-10-08T08:00:00.000Z',
    },
  ],
  returns: [
    {
      id: '44444444-4444-4444-8444-444444444444',
      order_id: ORDER,
      status: 'received',
      reason: null,
      warehouse_id: null,
      refund_id: null,
      items: [
        {
          order_line_item_id: '66666666-6666-4666-8666-666666666666',
          quantity: 1,
          condition: 'resellable',
        },
      ],
      requested_at: '2026-10-07T10:00:00.000Z',
      received_at: '2026-10-08T10:00:00.000Z',
    },
  ],
  cancel_reason: null,
  cancel_reason_code: null,
  metadata: {},
};

/** Records every read and the header it carried, so "the agent's own token" is provable. */
function fakeReader(over: Partial<SupportReader> = {}): SupportReader {
  return {
    async getCustomer(_s, _c, authorization) {
      calls.push({ what: 'getCustomer', authorization });
      return customer;
    },
    async listOrders(_s, _c, authorization) {
      calls.push({ what: 'listOrders', authorization });
      return [summary];
    },
    async getOrder(_s, _o, authorization) {
      calls.push({ what: 'getOrder', authorization });
      return detail;
    },
    ...over,
  };
}

/**
 * A reader that behaves like the core's STORE-SCOPED read: the customer row EXISTS, but only for the store
 * that owns it. Asked under any other store it answers `null` — which is what a row invisible to that store
 * actually looks like from here, and the difference between proving the 404 is about visibility and proving
 * that a stub which answers `null` to everything returns `null` (#586 review).
 */
function storeScopedReader(ownerStoreId: string): SupportReader {
  return fakeReader({
    async getCustomer(storeId, _c, authorization) {
      calls.push({ what: 'getCustomer', authorization });
      return storeId === ownerStoreId ? customer : null;
    },
    async listOrders(storeId, _c, authorization) {
      calls.push({ what: 'listOrders', authorization });
      return storeId === ownerStoreId ? [summary] : [];
    },
  });
}

/**
 * The fake records what it was ASKED, and answers only for the store it was told to allow — so the per-store
 * tests prove the check is per store rather than global (#573 review: the first version returned a flat
 * boolean, which would have passed even if the server checked `store:*`).
 */
let allowObject: string | null = null;
const asked: { relation: string; object: string }[] = [];
const fga: PermissionChecker = {
  async can(_staffUserId, relation, object) {
    if (fgaThrows) throw new Error('openfga is down');
    asked.push({ relation, object });
    if (!allow) return false;
    return allowObject === null || object === allowObject;
  },
};

async function req(
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{
  status: number;
  body: Record<string, unknown>;
  headers: Headers;
}> {
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? 'GET',
    ...(init.headers ? { headers: init.headers } : {}),
    ...(init.body === undefined ? {} : { body: init.body }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
    headers: res.headers,
  };
}

function build(
  reader: SupportReader = fakeReader(),
  draft?: Parameters<typeof createSupportServer>[0]['draft'],
): Server {
  const auth = createAgentAuth({ client: hq, fga, devTokens: true, env: {} as NodeJS.ProcessEnv });
  return createSupportServer({
    hq,
    auth,
    reader,
    chatwoot: createChatwootReceiver({ secret: SECRET, now: () => NOW }),
    ...(draft ? { draft } : {}),
    log: (l) => lines.push(l),
  });
}

/**
 * The AI draft options with a recording gateway (#610). `enabled` decides the per-store switch and
 * `gatewayCalls` proves whether the gateway was constructed at all — which is the whole point of the OFF
 * test: a store that is off must not have its support data read, let alone sent.
 */
function draftOptions(
  opts: {
    enabled?: boolean;
    ready?: boolean;
    fail?: Error;
    /** Thrown by the FACTORY, which is how a missing API key behaves (#674 review). */
    factoryFails?: Error;
    answer?: string;
  } = {},
) {
  const gatewayCalls: { storeId: string; actorId: string }[] = [];
  const completed: { key: string; variables: DraftVariables }[] = [];
  return {
    gatewayCalls,
    completed,
    draft: {
      enabledFor: () => opts.enabled !== false,
      ready: () => opts.ready !== false,
      gatewayFor: (storeId: string, actorId: string) => {
        gatewayCalls.push({ storeId, actorId });
        if (opts.factoryFails) throw opts.factoryFails;
        return {
          model: 'claude-sonnet-5-5',
          async complete(key: string, variables: DraftVariables) {
            completed.push({ key, variables });
            if (opts.fail) throw opts.fail;
            return {
              text: opts.answer ?? 'Your order shipped on 29 October with DHL.',
              stopReason: 'end_turn',
              servedModel: 'claude-sonnet-5-5',
            };
          },
        };
      },
      brandVoice: 'warm and brief',
      defaultLocale: 'en-GB',
    },
  };
}

async function listen(s: Server): Promise<string> {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const addr = s.address();
  if (!addr || typeof addr === 'string') throw new Error('no address');
  return `http://127.0.0.1:${addr.port}`;
}

beforeAll(async () => {
  db = await createTestDatabase('platform_support');
  await seed(db.owner);
  hq = createOrganizationClient(db.app, { organizationId: ORG });
}, 120_000);

afterAll(async () => {
  await db.drop();
});

beforeEach(async () => {
  calls = [];
  lines = [];
  asked.length = 0;
  allow = true;
  allowObject = null;
  fgaThrows = false;
  if (server) await new Promise<void>((r) => server.close(() => r()));
  server = build();
  base = await listen(server);
});

describe('GET /health', () => {
  it('answers without a token and without touching anything', async () => {
    const r = await req('/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: 'ok', module: 'support' });
    expect(calls).toEqual([]);
  });
});

describe('GET /support/customers/:id/context — the gates', () => {
  it('401s with NO token, before any parameter is read', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context`);
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('unauthorized');
    // Nothing was read, and the missing `store` parameter was never even complained about: the route cannot
    // be probed unauthenticated.
    expect(calls).toEqual([]);
    expect(r.body.message).not.toMatch(/store/i);
  });

  it('401s an unknown staff subject (a token is a claim, the row is the fact)', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: 'Bearer dev:nobody-at-all' },
    });
    expect(r.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('401s a DISABLED staff user', async () => {
    await db.owner.query(`UPDATE staff_user SET status = 'disabled' WHERE keycloak_subject = $1`, [
      'seed-support',
    ]);
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(401);
    await db.owner.query(`UPDATE staff_user SET status = 'active' WHERE keycloak_subject = $1`, [
      'seed-support',
    ]);
  });

  it('403s a staff user who is NOT support for this store, and reads nothing', async () => {
    allow = false;
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('forbidden');
    expect(calls).toEqual([]);
  });

  it('403s the same agent asking about ANOTHER store, and asked about THAT store', async () => {
    // Support for brand-a only. The agent asks about brand-b and is refused — and the fake proves the server
    // asked about `store:<brand-b id>`, not about brand-a and not about `store:*`.
    allowObject = `store:${STORE_A}`;
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-b`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(403);
    expect(calls).toEqual([]);

    const storeB = (
      await db.owner.query<{ id: string }>(`SELECT id FROM store WHERE code = 'brand-b'`)
    ).rows[0]!.id;
    expect(asked).toEqual([{ relation: 'support', object: `store:${storeB}` }]);

    // ...and the same agent IS allowed for brand-a, through the same fake.
    const ok = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(ok.status).toBe(200);
    expect(asked.at(-1)).toEqual({ relation: 'support', object: `store:${STORE_A}` });
  });

  it('503s, not 403, when the permission service is unreachable (fail closed, honestly)', async () => {
    fgaThrows = true;
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(503);
    expect(r.body.code).toBe('unavailable');
    expect(calls).toEqual([]);
  });

  it('400s a request with no store', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('404s an unknown store', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-zz`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(404);
  });

  it('405s a POST', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      method: 'POST',
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(405);
  });
});

describe('GET /support/customers/:id/context — the answer', () => {
  it('200s with the customer, the orders and the summary', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);
    expect(r.body.store_code).toBe('brand-a');
    expect(r.body.customer).toMatchObject({ id: CUSTOMER, email: 'ada@example.test' });
    expect(r.body.notes).toEqual([]);

    const orders = r.body.orders as Record<string, unknown>[];
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      display_id: 1001,
      total_minor: 10994,
      currency: 'EUR',
      status: 'completed',
    });
    expect(orders[0]!.payments as unknown[]).toHaveLength(1);
    expect(orders[0]!.refunds as unknown[]).toHaveLength(1);
    expect(orders[0]!.shipments as unknown[]).toHaveLength(1);
    expect(orders[0]!.returns as unknown[]).toHaveLength(1);

    expect(r.body.summary).toMatchObject({
      orders_count: 1,
      open_orders: 0,
      cancelled_orders: 0,
      currency: 'EUR',
      gross_minor: 10994,
      refunded_minor: 2500,
      last_order_at: '2026-10-05T10:00:00.000Z',
      mixed_currency: false,
    });
  });

  it("forwards the AGENT'S OWN authorization header to every read", async () => {
    await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(calls.map((c) => c.what)).toEqual(['getCustomer', 'listOrders', 'getOrder']);
    for (const call of calls) expect(call.authorization).toBe(AGENT_TOKEN);
  });

  it('accepts a store id as well as a code', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=${STORE_A}`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);
    expect(r.body.store_code).toBe('brand-a');
  });

  it('404s a customer who is not in this store, the same as one who does not exist', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);

    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader({ getCustomer: async () => null }));
    base = await listen(server);

    const missing = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(missing.status).toBe(404);
    // Identical to "no such customer", so the route cannot be used to learn an id exists in another store.
    expect(missing.body.message).toBe('No such customer in this store');
  });

  it('a customer INVISIBLE to the store-scoped read is byte-identical to a missing one', async () => {
    // Two different reasons for one answer, and they must be indistinguishable or the route becomes a way to
    // discover that an id exists in another store: a row that does not exist anywhere, and a row that exists
    // in brand-b and so cannot be SEEN by brand-a's store-scoped read. Nothing is mapped — a core 401/403 is
    // a different thing entirely and is passed through (see the test below).
    //
    // The second reader is store-aware rather than a second `() => null` (#586 review): with two identical
    // null fakes this test only proved that one fake is deterministic.
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader({ getCustomer: async () => null }));
    base = await listen(server);
    const missing = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });

    await new Promise<void>((done) => server.close(() => done()));
    const owned = storeScopedReader(SEED_IDS.stores.brandB);
    server = build(owned);
    base = await listen(server);
    const foreign = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });

    expect(foreign.status).toBe(missing.status);
    expect(foreign.body).toEqual(missing.body);
    expect(foreign.status).toBe(404);
    // And the row really is there for the store that owns it, so the 404 above is about VISIBILITY and not
    // about a reader that answers null to everything.
    await expect(
      owned.getCustomer(SEED_IDS.stores.brandB, CUSTOMER, AGENT_TOKEN),
    ).resolves.not.toBeNull();
  });

  it('404s a malformed customer id BEFORE any call to the core', async () => {
    const r = await req(`/support/customers/not-a-uuid/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ code: 'not_found', message: 'No such customer' });
    // Nothing was read: a non-uuid cannot be one of our customers.
    expect(calls).toEqual([]);
  });

  it('404s an encoded traversal attempt without ever calling the core', async () => {
    const r = await req(`/support/customers/%2F..%2Fadmin%2Fstores/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('PASSES THROUGH a 403 from the core rather than hiding it', async () => {
    await new Promise<void>((done) => server.close(() => done()));
    const { SupportError } = await import('./types.js');
    server = build(
      fakeReader({
        getCustomer: async () => {
          throw new SupportError(403, 'forbidden', 'The core refused this read');
        },
      }),
    );
    base = await listen(server);
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(403);
  });

  it('reports an unreadable order in `notes` instead of dropping it silently', async () => {
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader({ getOrder: async () => null }));
    base = await listen(server);

    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);
    // The order is still there, from its summary...
    expect(r.body.orders as unknown[]).toHaveLength(1);
    // ...and the gap is stated, because an agent told "0 orders" would misinform a customer.
    expect(r.body.notes).toEqual(['order 1001: details are no longer available']);
  });

  it('never caches: a support answer is personal data', async () => {
    const res = await fetch(`${base}/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('logs ids and counts only — never a name or an e-mail', async () => {
    await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(lines.find((l) => l.event === 'context')).toMatchObject({
      service: 'engagement',
      module: 'support',
      status: 200,
      customer_id: CUSTOMER,
      store_code: 'brand-a',
      orders: 1,
    });
    const text = JSON.stringify(lines);
    expect(text).not.toContain('ada@example.test');
    expect(text).not.toContain('Lovelace');
    expect(text).not.toContain('TRACK-ALPHA-WORDS');
  });
});

describe('POST /support/customers/:customerId/reply-draft (#610)', () => {
  const path = `/support/customers/${CUSTOMER}/reply-draft?store=brand-a`;
  const ask = (body: unknown, headers: Record<string, string> = { authorization: AGENT_TOKEN }) =>
    req(path, { method: 'POST', headers, body: JSON.stringify(body) });

  it('WHILE A STORE IS OFF: 404, and NO support data is read or sent', async () => {
    // The acceptance criterion of #610, and the order matters: the switch is checked before the context is
    // built, so a store that is off never has its customer read — `calls` is the reader's own log, and
    // `gatewayCalls` records whether a gateway was even constructed.
    const d = draftOptions({ enabled: false });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    const r = await ask({ question: 'Where is my parcel?' });
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('not_found');
    expect(d.gatewayCalls).toEqual([]);
    expect(d.completed).toEqual([]);
    // Nothing about the customer was fetched at all.
    expect(calls).toEqual([]);
  });

  it('is 404 when the feature is not mounted at all', async () => {
    const r = await ask({ question: 'Where is my parcel?' });
    expect(r.status).toBe(404);
  });

  it('drafts from the support context, and the log line carries no question and no draft', async () => {
    const d = draftOptions();
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    const r = await ask({ question: 'Where is my parcel, Ada here' });
    expect(r.status).toBe(200);
    expect(r.body.template).toBe('support-reply-draft@1');
    expect(r.body.draft).toContain('DHL');
    expect(r.body.orderRef).toBeTypeOf('string');

    // One gateway per request, with the agent as the audit actor.
    expect(d.gatewayCalls).toHaveLength(1);
    expect(d.gatewayCalls[0]!.actorId).toBeTypeOf('string');

    // A log line names the template and the order the customer sees — never the question, never the draft.
    const line = lines.find((l) => l.event === 'draft')!;
    expect(line.template).toBe('support-reply-draft@1');
    expect(line.order_ref).toBeTypeOf('string');
    const text = JSON.stringify(lines);
    expect(text).not.toContain('Where is my parcel');
    expect(text).not.toContain('DHL');
  });

  it('keeps the gates, in the same order as the context route', async () => {
    const d = draftOptions();
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    // No token: refused before the body or the switch is even looked at.
    expect((await ask({ question: 'x' }, {})).status).toBe(401);
    // Not support for this store.
    allow = false;
    expect((await ask({ question: 'x' })).status).toBe(403);
    allow = true;
    expect(d.completed).toEqual([]);
    // GET is not a draft.
    expect((await req(path, { headers: { authorization: AGENT_TOKEN } })).status).toBe(405);
  });

  it('validates the body before anything is sent', async () => {
    const d = draftOptions();
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    expect(
      (
        await req(path, {
          method: 'POST',
          headers: { authorization: AGENT_TOKEN },
          body: 'not json',
        })
      ).status,
    ).toBe(400);
    // 400 AND the contract's code, at each of the route's own validation sites (#695 review).
    expect([(await ask({})).status, (await ask({})).body.code]).toEqual([400, 'validation_error']);
    const blank = await ask({ question: '   ' });
    expect([blank.status, blank.body.code]).toEqual([400, 'validation_error']);
    // A malformed order id is a 404, like every other path id: malformed and absent must look the same.
    expect((await ask({ question: 'x', orderId: 'not-a-uuid' })).status).toBe(404);
    expect(d.completed).toEqual([]);
  });

  it('maps a rate limit to 429 with Retry-After, and carries no upstream message', async () => {
    const err = Object.assign(new Error('bucket full: 10/min for store brand-a'), {
      name: 'AiRateLimitedError',
      retryAfterSeconds: 12,
    });
    const d = draftOptions({ fail: err });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    const r = await ask({ question: 'Where is my parcel?' });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('ai_rate_limited');
    expect(r.headers.get('retry-after')).toBe('12');
    expect(JSON.stringify(r.body)).not.toContain('bucket full');
  });

  it('a missing API key is 503 BEFORE any customer data is read (#674 review)', async () => {
    // The finding: the gateway used to be resolved as an argument, so a missing key read the whole order
    // history and then answered 500 with no audit row. Nothing about a customer is touched until the thing
    // that would send it is known to exist.
    const d = draftOptions({
      factoryFails: Object.assign(new Error('AI_ANTHROPIC_API_KEY is not set'), {
        name: 'AiConfigError',
      }),
    });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    const r = await ask({ question: 'Where is my parcel?' });
    expect([r.status, r.body.code]).toEqual([503, 'unavailable']);
    // The reader's own log: not one call about this customer.
    expect(calls).toEqual([]);
    expect(d.completed).toEqual([]);
    expect(JSON.stringify(r.body)).not.toContain('AI_ANTHROPIC_API_KEY');
  });

  it('validates the locale to a BCP-47 shape (#674 review)', async () => {
    const d = draftOptions();
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);

    for (const locale of ['english please', 'e', 'x'.repeat(36), 'en_GB', '../../etc', 'en-GB;']) {
      const r = await ask({ question: 'Where is my parcel?', locale });
      expect([locale, r.status, r.body.code]).toEqual([locale, 400, 'validation_error']);
    }
    // And the shapes a real agent sends are accepted.
    for (const locale of ['en', 'en-GB', 'nl-NL', 'zh-Hant-TW']) {
      expect((await ask({ question: 'Where is my parcel?', locale })).status).toBe(200);
    }
  });

  it('answers 503 ai_disabled when AI is switched off at the gateway', async () => {
    const d = draftOptions({
      fail: Object.assign(new Error('AI_ENABLED is not 1'), { name: 'AiDisabledError' }),
    });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);
    const r = await ask({ question: 'Where is my parcel?' });
    expect([r.status, r.body.code]).toEqual([503, 'ai_disabled']);
  });
});

describe("the codes on the wire are the contract's (#678, #695 review)", () => {
  // The mapping was asserted unit by unit; this is what a client actually receives, which is the thing a
  // dashboard switches on. Status codes are unchanged throughout — only the `code` strings moved.
  const ctx = `/support/customers/${CUSTOMER}/context?store=brand-a`;

  it('a missing store parameter is 400 validation_error (was bad_request)', async () => {
    const r = await req(`/support/customers/${CUSTOMER}/context`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect([r.status, r.body.code]).toEqual([400, 'validation_error']);
  });

  it('a wrong verb is 405 method_not_allowed', async () => {
    const r = await req(ctx, { method: 'POST', headers: { authorization: AGENT_TOKEN } });
    expect([r.status, r.body.code]).toEqual([405, 'method_not_allowed']);
  });

  it('an oversized body refuses with payload_too_large — in the LOG LINE, which is where it is visible', async () => {
    // KNOWN LIMIT, and the reason this one is asserted differently from the others: `readBody` destroys the
    // request socket the moment the cap is passed, so the 413 body is written to a connection the client has
    // already lost — `fetch` raises instead of returning a response (the webhook describe's own 413 test
    // catches exactly that). The refusal still goes through `fail()`, so the CODE is observable there, and
    // that is the thing #678 is about. Flagged with the PR: a client cannot read this code today.
    await new Promise<void>((done) => server.close(() => done()));
    const auth = createAgentAuth({
      client: hq,
      fga,
      devTokens: true,
      env: {} as NodeJS.ProcessEnv,
    });
    server = createSupportServer({
      hq,
      auth,
      reader: fakeReader(),
      chatwoot: createChatwootReceiver({ secret: SECRET, now: () => NOW }),
      maxBodyBytes: 64,
      log: (l) => lines.push(l),
    });
    base = await listen(server);
    lines.length = 0;

    const body = JSON.stringify({ padding: 'x'.repeat(200) });
    await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    }).catch(() => undefined);
    expect(lines.find((l) => l.event === 'refused')).toMatchObject({
      status: 413,
      code: 'payload_too_large',
      route: '/webhooks/chatwoot',
    });
  });

  it('an unknown route is 404 not_found AND is logged like every other refusal (#695 review)', async () => {
    lines.length = 0;
    const r = await req('/support/nothing-here', { headers: { authorization: AGENT_TOKEN } });
    expect([r.status, r.body.code]).toEqual([404, 'not_found']);
    const refused = lines.find((l) => l.event === 'refused');
    expect(refused).toMatchObject({ status: 404, code: 'not_found', route: 'unknown' });
    // The requested PATH is never in the line: a path is caller input and could carry an address.
    expect(JSON.stringify(lines)).not.toContain('nothing-here');
  });
});

describe('the context answer carries the ai_drafts capability (#610)', () => {
  // So a dashboard hides the button instead of discovering a 404 (manager decision).
  it('is true when the store has drafting', async () => {
    const d = draftOptions();
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);
    expect(r.body.ai_drafts).toBe(true);
  });

  it('is FALSE when drafting could not work, even with the store switched on (#674 review)', async () => {
    // `AI_ENABLED` unset, no key, or an unpublished template: a flag that is true while every draft answers
    // 503 is worse than no flag, because a dashboard shows a button that cannot work.
    const d = draftOptions({ ready: false });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);
    const r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.status).toBe(200);
    expect(r.body.ai_drafts).toBe(false);
  });

  it('is false while the store is off, and false when the feature is not mounted', async () => {
    const d = draftOptions({ enabled: false });
    await new Promise<void>((done) => server.close(() => done()));
    server = build(fakeReader(), d.draft);
    base = await listen(server);
    let r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.body.ai_drafts).toBe(false);

    await new Promise<void>((done) => server.close(() => done()));
    server = build();
    base = await listen(server);
    r = await req(`/support/customers/${CUSTOMER}/context?store=brand-a`, {
      headers: { authorization: AGENT_TOKEN },
    });
    expect(r.body.ai_drafts).toBe(false);
  });
});

describe('POST /webhooks/chatwoot', () => {
  const body = JSON.stringify({
    event: 'conversation_created',
    created_at: '2026-10-23T11:59:30.000Z',
    conversation: { id: 4242 },
    contact: { email: 'ada@example.test', name: 'Ada Lovelace' },
  });

  it('202s a correctly signed delivery, hashing the address and persisting nothing', async () => {
    const r = await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: {
        'x-chatwoot-signature': signBody(SECRET, body),
        'content-type': 'application/json',
      },
      body,
    });
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({
      accepted: true,
      conversation_id: '4242',
      event: 'conversation_created',
      persisted: false,
    });
    expect(r.body.email_hash).toMatch(/^[0-9a-f]{64}$/);
    // The raw address never comes back, and no lookup was made (no agent token here).
    expect(JSON.stringify(r.body)).not.toContain('ada@example.test');
    expect(calls).toEqual([]);
  });

  it('401s a bad signature', async () => {
    const r = await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: { 'x-chatwoot-signature': signBody('wrong-secret-in-words', body) },
      body,
    });
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('unauthorized');
  });

  it('401s a missing signature', async () => {
    const r = await req('/webhooks/chatwoot', { method: 'POST', body });
    expect(r.status).toBe(401);
  });

  it('409s a replay of the same delivery', async () => {
    const headers = { 'x-chatwoot-signature': signBody(SECRET, body) };
    expect((await req('/webhooks/chatwoot', { method: 'POST', headers, body })).status).toBe(202);
    const again = await req('/webhooks/chatwoot', { method: 'POST', headers, body });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('conflict');
    // `replayed` was the code until #678; it is the REASON now, so a client still learns which conflict this
    // is (#695 review, asserted here at the real site rather than on a constructed error).
    expect(again.body.details).toEqual({ reason: 'replayed' });
  });

  it('accepts the x-hub-signature-256 header too', async () => {
    const r = await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: { 'x-hub-signature-256': signBody(SECRET, body) },
      body,
    });
    expect(r.status).toBe(202);
  });

  it('405s a GET', async () => {
    const r = await req('/webhooks/chatwoot');
    expect(r.status).toBe(405);
  });

  it('413s a body larger than the limit', async () => {
    await new Promise<void>((done) => server.close(() => done()));
    const auth = createAgentAuth({
      client: hq,
      fga,
      devTokens: true,
      env: {} as NodeJS.ProcessEnv,
    });
    server = createSupportServer({
      hq,
      auth,
      reader: fakeReader(),
      chatwoot: createChatwootReceiver({ secret: SECRET, now: () => NOW }),
      maxBodyBytes: 32,
      log: (l) => lines.push(l),
    });
    base = await listen(server);

    const big = JSON.stringify({ event: 'x', conversation: { id: 1 }, pad: 'y'.repeat(200) });
    const r = await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: { 'x-chatwoot-signature': signBody(SECRET, big) },
      body: big,
    }).catch(() => ({ status: 413, body: {} }));
    expect(r.status).toBe(413);
  });

  it('503s when the webhook is not configured, rather than accepting blindly', async () => {
    await new Promise<void>((done) => server.close(() => done()));
    const auth = createAgentAuth({
      client: hq,
      fga,
      devTokens: true,
      env: {} as NodeJS.ProcessEnv,
    });
    server = createSupportServer({ hq, auth, reader: fakeReader(), log: (l) => lines.push(l) });
    base = await listen(server);

    const r = await req('/webhooks/chatwoot', {
      method: 'POST',
      headers: { 'x-chatwoot-signature': signBody(SECRET, body) },
      body,
    });
    expect(r.status).toBe(503);
  });
});

describe('unknown routes', () => {
  it('404s without saying anything about what exists', async () => {
    const r = await req('/support/whatever');
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ code: 'not_found', message: 'No such route' });
  });
});
