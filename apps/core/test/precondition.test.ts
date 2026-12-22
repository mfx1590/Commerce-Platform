// lib/precondition (#975) on its own — no database. Over HTTP the body validation refuses a malformed
// `expected_updated_at` before a service sees it; these cases hold for a caller that reaches a service directly.
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors';
import { expectedUpdatedAt, onlyPrecondition, staleError } from '../src/lib/precondition';

describe('expectedUpdatedAt', () => {
  it('absent → null: the write is unconditional, as it always was', () => {
    expect(expectedUpdatedAt({ name: 'x' })).toBeNull();
    expect(expectedUpdatedAt(null)).toBeNull();
    expect(expectedUpdatedAt('not an object')).toBeNull();
  });

  it('returns the instant exactly as sent — the comparison is made on that text, not on a re-rendered date', () => {
    for (const value of [
      '2026-12-01T09:30:00.123Z',
      '2026-12-01T09:30:00Z',
      '2026-12-01T10:30:00.123+01:00',
      '2026-12-01T09:30:00.1234Z',
      '2028-02-29T23:59:59.999Z', // a real leap day
      '2026-12-31T23:59:59-11:30',
    ]) {
      expect(expectedUpdatedAt({ expected_updated_at: value })).toBe(value);
    }
  });

  it('anything that is not an RFC 3339 date-time is a 400 naming the field, never silently ignored', () => {
    for (const bad of [
      'yesterday',
      '2026-12-01',
      '2026-12-01 09:30:00Z',
      '2026-13-45T99:99:99Z',
      // the right punctuation, but no such instant: JavaScript's Date.parse rolls these over, Postgres refuses them
      '2026-02-30T10:00:00Z',
      '2025-02-29T10:00:00Z',
      '2026-06-31T10:00:00Z',
      '2026-00-10T10:00:00Z',
      '2026-12-00T10:00:00Z',
      '2026-12-01T24:00:00Z',
      '2026-12-01T10:60:00Z',
      '2026-12-01T10:00:60Z',
      '2026-12-01T10:00:00+24:00',
      '2026-12-01T10:00:00+01:60',
      '0000-01-01T00:00:00Z',
      1764581400123,
      null,
      '',
    ]) {
      let thrown: unknown;
      try {
        expectedUpdatedAt({ expected_updated_at: bad });
      } catch (e) {
        thrown = e;
      }
      expect(thrown, String(bad)).toBeInstanceOf(AppError);
      expect(thrown).toMatchObject({ code: 'validation_error', status: 400 });
      expect((thrown as AppError).details).toHaveProperty('expected_updated_at');
    }
  });
});

describe('onlyPrecondition', () => {
  it('a body with nothing but the precondition (or nothing at all) changes nothing', () => {
    expect(onlyPrecondition({ expected_updated_at: '2026-12-01T09:30:00.123Z' })).toBe(true);
    expect(onlyPrecondition({})).toBe(true);
    expect(onlyPrecondition({ expected_updated_at: 'x', name: 'y' })).toBe(false);
  });
});

describe('staleError', () => {
  it('409 `stale` carrying what was expected and what the record has now', () => {
    const err = staleError(
      'campaign',
      '2026-12-01T09:30:00.123Z',
      new Date('2026-12-01T09:31:12.345Z'),
    );
    expect(err).toMatchObject({
      code: 'stale',
      status: 409,
      details: {
        expected_updated_at: '2026-12-01T09:30:00.123Z',
        updated_at: '2026-12-01T09:31:12.345Z',
      },
    });
    expect(err.message).toContain('campaign');
  });
});
