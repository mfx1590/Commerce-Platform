/**
 * Server-action arguments through React's own encoder and decoder (#1011 review).
 *
 * React drops an object property whose value is `undefined` on the way to a server action. A settings card sent
 * `{ path: undefined }` to clear a setting; the action received `{}`, changed nothing and answered "Saved". These
 * tests send real argument lists through the real encoding, so a meaning carried by `undefined` shows up as lost.
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The client half of the encoding runs anywhere; the server half needs the `react-server` condition (a child).
const { encodeReply } = (await import(
  resolve(process.cwd(), 'node_modules/next/dist/compiled/react-server-dom-webpack/client.edge.js')
)) as { encodeReply: (value: unknown) => Promise<string | FormData> };

async function throughTheWire(args: unknown[]): Promise<unknown> {
  const body = await encodeReply(args);
  if (typeof body !== 'string') throw new Error('expected a string body for plain values');
  const child = spawnSync(
    process.execPath,
    ['--conditions=react-server', resolve(process.cwd(), 'test/helpers/decode-reply.mjs')],
    { input: body, encoding: 'utf8' },
  );
  if (child.status !== 0) throw new Error(child.stderr);
  return JSON.parse(child.stdout);
}

describe('what a server action receives', () => {
  it('drops an undefined property, which is why "clear" can never be undefined', async () => {
    expect(await throughTheWire([{ a: undefined, c: null }])).toEqual([{ c: null }]);
  });

  it('a settings clear sent as null arrives as null, path and confirmation alike', async () => {
    const values = { support_refund_limit_minor: null, 'tax.prices_include_tax': true };
    const confirmed = [{ path: 'support_refund_limit_minor', to: null }];
    expect(await throughTheWire(['store', 'refunds', values, 'loaded', confirmed])).toEqual([
      'store',
      'refunds',
      values,
      'loaded',
      confirmed,
    ]);
  });

  it('the refund limit map, `{}` included, arrives as sent', async () => {
    for (const map of [{}, { EUR: 5000, JPY: 0 }]) {
      expect(await throughTheWire([{ support_refund_limit_minor: map }])).toEqual([
        { support_refund_limit_minor: map },
      ]);
    }
  });
});
