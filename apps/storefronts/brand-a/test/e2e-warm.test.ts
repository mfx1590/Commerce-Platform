import { describe, expect, it } from 'vitest';
import { READY_DEADLINE_MS, warmUpPath, warmUpServer } from '../scripts/e2e-warm.mjs';

/**
 * The e2e server's readiness check. Ready means the app serves its page and one of its chunks
 * CORRECTLY twice in a row. It no longer means "under 1000 ms": on a loaded machine that proxy never
 * came true (12-22, brands C and D could not run at all). Each case below runs on a fake clock.
 * #441 part 4: a redirect is a configuration error and fails at once.
 */
interface Answer {
  status: number;
  body?: string;
  type?: string;
  location?: string;
  /** How long this answer takes on the fake clock. */
  ms?: number;
}

const PAGE =
  '<!DOCTYPE html><html lang="en-US"><head><script src="/_next/static/chunks/main-abc.js" async=""></script></head></html>';
const HTML = 'text/html; charset=utf-8';
const JS = 'application/javascript; charset=UTF-8';
const GOOD: Record<string, () => Answer> = {
  '/en-US': () => ({ status: 200, body: PAGE, type: HTML }),
  '/_next/static/chunks/main-abc.js': () => ({
    status: 200,
    body: '(self.webpackChunk=[])',
    type: JS,
  }),
};

function server(answers: Record<string, () => Answer>) {
  const calls: string[] = [];
  let clock = 0;
  const fetchImpl = (async (url: string) => {
    const path = new URL(url).pathname;
    calls.push(path);
    const answer: Answer = (
      answers[path] ?? (() => ({ status: 404, body: 'Not Found', type: HTML }))
    )();
    clock += answer.ms ?? 10;
    const headers: Record<string, string | undefined> = {
      location: answer.location,
      'content-type': answer.type,
    };
    return {
      status: answer.status,
      headers: { get: (name: string) => headers[name] ?? null },
      text: async () => answer.body ?? '',
    };
  }) as unknown as typeof fetch;
  const lines: string[] = [];
  const options = {
    appUrl: 'http://127.0.0.1:3103',
    path: '/en-US',
    fetchImpl,
    now: () => clock,
    sleep: async (ms: number) => {
      clock += ms;
    },
    log: (line: string) => lines.push(line),
  };
  return { calls, lines, options, elapsed: () => clock };
}

describe('warmUpPath', () => {
  it('is the app’s default locale', () => {
    expect(warmUpPath({})).toBe('/en-GB');
    expect(warmUpPath({ SUPPORTED_LOCALES: 'en-US' })).toBe('/en-US');
    expect(warmUpPath({ SUPPORTED_LOCALES: 'en-GB,de-DE', DEFAULT_LOCALE: 'de-DE' })).toBe(
      '/de-DE',
    );
  });
});

describe('warmUpServer: ready means correct, not fast', () => {
  it('is ready when the page and its chunk answer correctly twice in a row', async () => {
    const { calls, options } = server(GOOD);
    await expect(warmUpServer(options)).resolves.toBeUndefined();
    expect(calls).toEqual([
      '/en-US',
      '/_next/static/chunks/main-abc.js',
      '/en-US',
      '/_next/static/chunks/main-abc.js',
    ]);
  });

  it('is ready on a loaded machine: every answer takes seconds, none is wrong', async () => {
    // What window 10 saw: a page and chunks answering in 1.5–10 s. The old rule (under 1000 ms,
    // twice, within 120 s) never came true; the app was serving correctly all along.
    const { options, elapsed } = server({
      '/en-US': () => ({ ...GOOD['/en-US']!(), ms: 9_000 }),
      '/_next/static/chunks/main-abc.js': () => ({
        ...GOOD['/_next/static/chunks/main-abc.js']!(),
        ms: 4_000,
      }),
    });
    await expect(warmUpServer(options)).resolves.toBeUndefined();
    expect(elapsed()).toBeGreaterThan(20_000);
  });

  it('needs the good rounds in a row: a bad round in between starts the count again', async () => {
    let round = 0;
    const { calls, options } = server({
      ...GOOD,
      '/en-US': () => {
        round += 1;
        return round === 2 ? { status: 500, body: 'boom', type: HTML } : GOOD['/en-US']!();
      },
    });
    await warmUpServer(options);
    // good, bad, good, good
    expect(calls.filter((path) => path === '/en-US')).toHaveLength(4);
  });
});

describe('warmUpServer: never ready when something is wrong, and says what', () => {
  const failsWith = async (answers: Record<string, () => Answer>, message: RegExp) => {
    const { options } = server(answers);
    await expect(warmUpServer({ ...options, deadlineMs: 10_000 })).rejects.toThrow(message);
  };

  it('a chunk the page loads is missing (404)', async () => {
    await failsWith(
      { '/en-US': GOOD['/en-US']! },
      /not ready within 10 s.*\/_next\/static\/chunks\/main-abc\.js answered 404/,
    );
  });

  it('a chunk answers 200 with an HTML page instead of JavaScript', async () => {
    await failsWith(
      {
        ...GOOD,
        '/_next/static/chunks/main-abc.js': () => ({
          status: 200,
          body: '<html></html>',
          type: HTML,
        }),
      },
      /main-abc\.js answered as text\/html; charset=utf-8, not JavaScript/,
    );
  });

  it('the page answers, but not as this app (no lang, no chunk, an error)', async () => {
    await failsWith(
      {
        ...GOOD,
        '/en-US': () => ({ status: 200, body: '<html lang="en-GB"></html>', type: HTML }),
      },
      /\/en-US the document is not lang="en-US"/,
    );
    await failsWith(
      {
        ...GOOD,
        '/en-US': () => ({ status: 200, body: '<html lang="en-US"></html>', type: HTML }),
      },
      /\/en-US it references no \/_next\/static\/chunks\/\*\.js/,
    );
    await failsWith({ '/en-US': () => ({ status: 503, type: HTML }) }, /\/en-US answered 503/);
  });

  it('fails at once on a redirect, naming where it points', async () => {
    const { calls, options } = server({
      '/en-US': () => ({ status: 307, body: '/en-US/en-GB', location: '/en-US/en-GB' }),
    });
    await expect(warmUpServer(options)).rejects.toThrow(/\/en-US answered 307 → \/en-US\/en-GB/);
    expect(calls).toEqual(['/en-US']);
  });

  it('gives a slow machine minutes, not seconds', () => {
    expect(READY_DEADLINE_MS).toBeGreaterThanOrEqual(300_000);
  });
});
