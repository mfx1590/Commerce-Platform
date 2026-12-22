import { localeConfigFromEnv } from '../src/i18n/locale-config.mjs';

/**
 * The e2e server's readiness check (moved out of `scripts/e2e-server.mjs` so it can be tested,
 * #441 part 4).
 *
 * **Ready means correct, not fast.** A round is good when the app's own page answers 200 as this
 * app's HTML (the locale's `lang`, at least one of its static chunks referenced) and one of those
 * chunks answers 200 as JavaScript. Ready is `streak` good rounds in a row. There is no timing
 * threshold.
 *
 * Why the warm-up exists (#298 review): Playwright used to start its workers the moment the app's
 * port answered, seconds after `next build`, and the first specs timed out on 10-second first
 * renders. The cure that shipped was "a page and a chunk each under 1000 ms, twice in a row within
 * 120 s". The real fix was the warm-up itself: these requests pay for the cold first render, so no
 * spec does. The 1000 ms was a proxy for "the cold work is done", and on a loaded machine the proxy
 * never came true even though the app was serving correctly. Window 10 could not run brand C or D at
 * all (12-22), and brand B passed by luck (46 ms, then 1475 ms). A check that gates merges must not
 * depend on how busy the machine is. Each spec has its own timeouts for speed; this check answers
 * whether the server is serving this app.
 *
 * **The page is the app's own default locale** (`localeConfigFromEnv`, the definition routing uses),
 * never a literal: brand C sells `en-US`, and `/en-GB` there is not a page at all.
 *
 * **A redirect is a configuration error, not "not yet".** next-intl answers an unknown locale with
 * `307 → /<default>/<path>`. It fails at once and names where it points.
 */

/** Good rounds in a row: one more after the first proves the first was not a fluke of a restart. */
export const READY_STREAK = 2;
/** Generous on purpose: a loaded machine is slow, not broken. Only a server that never serves fails. */
export const READY_DEADLINE_MS = 300_000;
/** One request may take this long before it counts as no answer (a cold first render is slow). */
export const REQUEST_TIMEOUT_MS = 60_000;

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function warmUpPath(env) {
  return `/${localeConfigFromEnv(env).defaultLocale}`;
}

/** Thrown for a configuration problem a retry cannot fix: stop at once. */
class WarmUpRedirect extends Error {}

const CHUNK = /"(\/_next\/static\/chunks\/[^"?#]+\.js)"/g;

/**
 * Why a page body is not this app's page, or null when it is.
 * @param {string} body
 * @param {string} locale
 */
function pageProblem(body, locale) {
  if (!/<html[\s>]/i.test(body)) return 'the body is not an HTML document';
  if (!new RegExp(`<html[^>]*\\blang="${locale}"`, 'i').test(body)) {
    return `the document is not lang="${locale}"`;
  }
  if (!new RegExp(CHUNK.source).test(body)) return 'it references no /_next/static/chunks/*.js';
  return null;
}

/**
 * @param {{
 *   appUrl: string,
 *   path: string,
 *   fetchImpl?: typeof fetch,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 *   streak?: number,
 *   deadlineMs?: number,
 *   requestTimeoutMs?: number,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<void>}
 */
export async function warmUpServer(options) {
  const {
    appUrl,
    path,
    fetchImpl = fetch,
    now = () => globalThis.performance.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    streak: needed = READY_STREAK,
    deadlineMs = READY_DEADLINE_MS,
    requestTimeoutMs = REQUEST_TIMEOUT_MS,
    log = (line) => console.error(line),
  } = options;
  const locale = path.split('/')[1] ?? '';

  /** One GET: what came back, or why nothing usable did. */
  async function get(target) {
    const started = now();
    try {
      const response = await fetchImpl(appUrl + target, {
        headers: { 'user-agent': 'e2e-server warm-up' },
        redirect: 'manual',
        signal: globalThis.AbortSignal.timeout(requestTimeoutMs),
      });
      const body = await response.text();
      const ms = Math.round(now() - started);
      if (response.status >= 300 && response.status < 400) {
        throw new WarmUpRedirect(
          `[e2e-server] ${target} answered ${response.status} → ${
            response.headers.get('location') ?? '(no location)'
          }: the warm-up page must be a page. Is ${target.slice(1)} one of this app's locales ` +
            '(SUPPORTED_LOCALES / DEFAULT_LOCALE)?',
        );
      }
      return {
        status: response.status,
        type: response.headers.get('content-type') ?? '',
        body,
        ms,
      };
    } catch (error) {
      if (error instanceof WarmUpRedirect) throw error;
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** The last thing wrong with each target, for the message if it never comes right. */
  const lastProblem = new Map();
  const deadline = now() + deadlineMs;
  let streak = 0;
  let rounds = 0;

  while (now() < deadline) {
    rounds += 1;
    let good = false;
    let report;

    const page = await get(path);
    let problem =
      'error' in page
        ? `no answer (${page.error})`
        : page.status !== 200
          ? `answered ${page.status}`
          : pageProblem(page.body, locale);
    if (problem !== null) {
      lastProblem.set(path, `${path} ${problem}`);
      report = `${path} ${problem}`;
    } else {
      lastProblem.delete(path);
      // A chunk this page really loads: discovered from this round's page, never hard-coded.
      const chunkPath = [...page.body.matchAll(CHUNK)][0][1];
      const chunk = await get(chunkPath);
      problem =
        'error' in chunk
          ? `no answer (${chunk.error})`
          : chunk.status !== 200
            ? `answered ${chunk.status}`
            : !/javascript/i.test(chunk.type)
              ? `answered as ${chunk.type || 'no content type'}, not JavaScript`
              : chunk.body.trim() === '' || chunk.body.trimStart().startsWith('<')
                ? 'answered without JavaScript in the body'
                : null;
      if (problem !== null) {
        lastProblem.set('chunk', `${chunkPath} ${problem}`);
        report = `${path} ok (${page.ms} ms), ${chunkPath} ${problem}`;
      } else {
        lastProblem.delete('chunk');
        good = true;
        report = `${path} ok (${page.ms} ms), ${chunkPath} ok (${chunk.ms} ms)`;
      }
    }

    streak = good ? streak + 1 : 0;
    log(`[e2e-server] readiness ${rounds}: ${report}${good ? '' : ' — not yet'}`);
    if (streak >= needed) return;
    await sleep(1_000);
  }

  const never = [...lastProblem.values()];
  throw new Error(
    `[e2e-server] the app on ${appUrl} was not ready within ${deadlineMs / 1000} s ` +
      `(${needed} good rounds in a row needed, ${rounds} tried). Last seen: ${
        never.length > 0 ? never.join('; ') : 'good rounds, but never enough in a row'
      }`,
  );
}
