import { expect, test } from 'vitest';
import {
  breakdownOf,
  describe as inWords,
  EXAMPLE,
  isValid,
  queryOf,
  sameQuery,
  toQuery,
  toSearch,
} from './query';
import { example, hasFigures, reports } from './reports';

const query = { ...EXAMPLE, reporter: 'DE', flow: 'export' as const, partners: [] };

test('a query survives the address', () => {
  expect(toQuery(toSearch(query))).toEqual(query);
  expect(toQuery({})).toEqual(EXAMPLE);
});

test('a query in words', () => {
  expect(inWords(query)).toBe(
    'Germany exports to all partners: 76061193, 76061292, Jan 2024 to Sep 2026',
  );
});

test('every setting makes a different query', () => {
  expect(sameQuery(EXAMPLE, { ...EXAMPLE, products: EXAMPLE.products.toReversed() })).toBe(true);
  for (const change of [
    { products: ['7606'] },
    { partners: [] },
    { reporter: 'DE' },
    { flow: 'export' as const },
    { from: '2023-01' },
    { to: '2026-08' },
  ])
    expect(sameQuery(EXAMPLE, { ...EXAMPLE, ...change })).toBe(false);
});

test('queries that make no sense', () => {
  expect(isValid(query)).toBe(true);
  for (const change of [{ products: [] }, { from: '2024-13' }, { from: '2026-10' }])
    expect(isValid({ ...query, ...change })).toBe(false);
});

test('from a report to a query, and back', () => {
  const [a, , c, d] = reports;
  if (!a || !c || !d) throw new Error('missing');
  expect(queryOf(a, example('A'), ['primary', 'extrusions'])).toMatchObject({
    products: ['7601', '7604', '7608'],
    partners: [],
    from: '2023-01',
  });
  expect(queryOf(c, { ...example('C'), flow: 'export' }, [])).toMatchObject({
    products: ['76042910'],
    partners: ['CN'],
    flow: 'export',
    from: '2022-01',
  });
  expect(breakdownOf(query)).toEqual({ heading: '7606', reporter: 'DE', flow: 'export' });
  expect(breakdownOf({ ...query, products: ['7604', '7606'] })).toBeUndefined();
});

test('the prototype only has figures for its examples', () => {
  for (const report of reports) {
    const known = example(report.letter);
    expect(hasFigures(report, { ...known, flow: 'export', measure: 'value_eur' })).toBe(true);
    if (report.letter !== 'E') expect(hasFigures(report, { ...known, reporter: 'DE' })).toBe(false);
    if (report.inputs.includes('partner'))
      expect(hasFigures(report, { ...known, partner: 'IS' })).toBe(false);
    if (report.inputs.includes('product'))
      expect(hasFigures(report, { ...known, product: 'wire' })).toBe(false);
    if (report.inputs.includes('top'))
      expect(hasFigures(report, { ...known, top: '7' })).toBe(false);
  }
});
