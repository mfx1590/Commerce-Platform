/** The rule for a download no other site may start; `startedHere` says why each line is what it is. */
import { describe, expect, it } from 'vitest';
import { startedHere } from '@/lib/security/same-origin';

const APP = 'https://admin.example.test';
const started = (headers: Record<string, string>) => startedHere(new Headers(headers), APP);

describe('startedHere', () => {
  it.each([
    ['same-origin', true],
    ['none', true],
    ['same-site', false],
    ['cross-site', false],
    ['', false],
    ['something-new', false],
  ])('Sec-Fetch-Site: %s → %s', (site, expected) => {
    expect(started({ 'sec-fetch-site': site })).toBe(expected);
    // The browser's own word wins: a Referer never rescues a refused one.
    expect(started({ 'sec-fetch-site': site, referer: `${APP}/audit` })).toBe(expected);
  });

  it.each([
    [`${APP}/audit?tz=UTC`, true],
    [`${APP}/`, true],
    ['https://shop.example.test/', false],
    ['https://admin.example.test.evil.test/', false],
    ['http://admin.example.test/audit', false],
    ['https://admin.example.test:8443/audit', false],
    ['https://admin.example.test@evil.test/', false],
    ['not a url', false],
    ['', false],
  ])('absent, with Referer %s → %s', (referer, expected) => {
    expect(started({ referer })).toBe(expected);
  });

  it('absent, with no Referer either, is refused', () => {
    expect(started({})).toBe(false);
  });
});
