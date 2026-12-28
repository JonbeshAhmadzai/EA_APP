import { expect, it } from 'vitest';
import type { Refresh } from './base';
import { isLate, revisedText } from './refreshes';

const refresh = (more: Partial<Refresh>): Refresh => ({
  at: '2027-01-20T05:30:00Z',
  first: '2025-11',
  last: '2026-11',
  data_as_of: '2026-11',
  revised: [],
  ...more,
});
const days = (count: number) => Date.parse('2027-01-20T05:30:00Z') + count * 86_400_000;

it('says when the monthly refresh is late', () => {
  expect(isLate([refresh({})], days(44))).toBe(false);
  expect(isLate([refresh({})], days(46))).toBe(true);
});

it('does not take a backfill of an early year for a refresh', () => {
  const backfill = refresh({ at: '2027-03-01T00:00:00Z', first: '2018-01', last: '2018-12' });
  expect(isLate([refresh({}), backfill], days(46))).toBe(true);
  const newest = { ...backfill, first: '2026-01', last: '2026-11' };
  expect(isLate([refresh({}), newest], days(46))).toBe(false);
});

it('says which figures changed', () => {
  const month = { month: '2026-03', added: 0, removed: 0, changed: 1 };
  const text = (revised: Refresh['revised']) => revisedText([refresh({}), refresh({ revised })], 1);
  expect(text([])).toBe('No earlier figures changed');
  expect(text([month])).toBe('1 row changed, Mar 2026');
  expect(text([month, { month: '2026-05', added: 1000, removed: 200, changed: 3 }])).toBe(
    '1,204 rows changed, Mar 2026 to May 2026',
  );
  // Nothing to compare with.
  expect(revisedText([refresh({})], 0)).toBe('–');
});
