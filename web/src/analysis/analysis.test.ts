import { describe, expect, test } from 'vitest';
import {
  blockFindings,
  detailFindings,
  focusFindings,
  totalsFindings,
  trendFindings,
  type Context,
} from './findings';
import { formatAmount, formatChange, formatShare } from './format';
import { labels, monthLabel, ytdName } from './labels';
import { bind, type Row } from './queries';

const context: Context = {
  latest: '2026-09',
  measure: 'qty_tonnes',
  flow: 'import',
  trade: { partners: 'extra_eu' },
};
const texts = (findings: { text: string }[]) => findings.map((finding) => finding.text);

describe('bind', () => {
  test('numbers the parameters, also when one is used twice', () => {
    const sql = "SELECT $b, $a, $b -- not $c\nWHERE x = 'y'";
    expect(bind(sql, { a: 1, b: null })).toEqual({
      text: "SELECT $1, $2, $1 \nWHERE x = 'y'",
      values: [null, 1],
    });
  });

  test('refuses missing and unknown parameters', () => {
    expect(() => bind('SELECT $a', {})).toThrow('missing: [a]');
    expect(() => bind('SELECT $a', { a: 1, z: 2 })).toThrow('unknown: [z]');
  });
});

test('headers', () => {
  expect(labels('2026-09')).toEqual({
    y2: '2023',
    y1: '2024',
    y: '2025',
    ytd_prior: 'Jan–Sep 2025',
    ytd_current: 'Jan–Sep 2026',
    pct_year: '2025 vs 2024 %',
    pct_ytd: 'Jan–Sep 2026 vs 2025 %',
    share_y: 'Share 2025 %',
    share_ytd: 'Share Jan–Sep 2026 %',
  });
  expect(['2026-01', '2026-06', '2026-12'].map(ytdName)).toEqual(['Jan', 'H1', 'Jan–Dec']);
  expect(monthLabel('2024-03')).toBe('Mar 2024');
});

test('number formats', () => {
  expect(formatAmount(1234567.5, 'qty_tonnes')).toBe('1,234,568');
  expect(formatAmount(1234567.5, 'value_eur')).toBe('1,235');
  expect(formatAmount(0.4, 'qty_tonnes')).toBe('0');
  expect(formatAmount(null, 'qty_tonnes')).toBe('–');
  expect(formatChange(-0.0538)).toBe('-5.4%');
  expect(formatChange(-0.0001)).toBe('0.0%');
  expect(formatChange(null)).toBe('');
  expect(formatShare(null)).toBe('–');
  expect(formatShare(12.345)).toBe('1,234.5%');
});

const block: Row[] = [
  {
    kind: 'partner',
    name: 'Türkiye',
    y: 222654.684,
    ytd_current: 162131.989,
    pct_year: 0.05,
    pct_ytd: -0.0541,
  },
  { kind: 'rest', name: 'Rest of world', y: 900000, ytd_current: 3, pct_year: 1, pct_ytd: 2 },
  {
    kind: 'total',
    name: 'Total',
    y: 1122654.7,
    ytd_current: 162135,
    pct_year: -0.007,
    pct_ytd: null,
  },
];

const partner = (name: string, more: Partial<Row>): Row => ({ kind: 'partner', name, ...more });

describe('findings', () => {
  test('of a block of partners', () => {
    const findings = blockFindings(block, context);
    expect(texts(findings)).toEqual([
      'Türkiye was the largest named supplier outside the EU in 2025 with 222,655 t.',
      'Imports from Türkiye in Jan–Sep 2026 changed by -5.4% compared with Jan–Sep 2025.',
      'Total imports from countries outside the EU in 2025 were 1,122,655 t, a change of -0.7% compared with 2024.',
      'Total imports from countries outside the EU in Jan–Sep 2026 were 162,135 t.',
    ]);
    expect(findings.map((finding) => finding.cells)).toEqual([
      [{ row: 0, column: 'y' }],
      [{ row: 0, column: 'pct_ytd' }],
      [
        { row: 2, column: 'y' },
        { row: 2, column: 'pct_year' },
      ],
      [{ row: 2, column: 'ytd_current' }],
    ]);
  });

  test('of a total use the change of the same period', () => {
    const total = { kind: 'total', name: 'Total', y: 10, ytd_current: 6 };
    expect(texts(blockFindings([{ ...total, pct_year: 0.1, pct_ytd: 0.2 }], context))).toEqual([
      'Total imports from countries outside the EU in 2025 were 10 t, a change of 10.0% compared with 2024.',
      'Total imports from countries outside the EU in Jan–Sep 2026 were 6 t, a change of 20.0% compared with Jan–Sep 2025.',
    ]);
  });

  test('say which trade they are about', () => {
    const rows: Row[] = [
      partner('France', { y: 5, pct_ytd: 0.1 }),
      { kind: 'total', name: 'Total', y: 8 },
    ];
    const say = (more: Partial<Context>) => texts(blockFindings(rows, { ...context, ...more }));
    expect(say({ trade: { partners: 'intra_eu' }, flow: 'export' })).toEqual([
      'France was the largest named destination in the EU in 2025 with 5 t.',
      'Exports to France in Jan–Sep 2026 changed by 10.0% compared with Jan–Sep 2025.',
      'Total exports to EU countries in 2025 were 8 t.',
    ]);
    expect(say({ trade: { partners: 'all' } })).toEqual([
      'France was the largest named supplier in 2025 with 5 t.',
      'Imports from France in Jan–Sep 2026 changed by 10.0% compared with Jan–Sep 2025.',
      'Total imports in 2025 were 8 t.',
    ]);
  });

  test('of member states and one partner', () => {
    const rows: Row[] = [
      { kind: 'reporter', name: 'Germany', y: 5, pct_ytd: 0.1 },
      { kind: 'total', name: 'EU27 total', y: 8 },
    ];
    const one: Context = { ...context, trade: { partner: 'Türkiye' } };
    expect(texts(blockFindings(rows, one))).toEqual([
      'Germany was the largest EU destination in 2025 with 5 t.',
      'Imports by Germany from Türkiye in Jan–Sep 2026 changed by 10.0% compared with Jan–Sep 2025.',
      'Total imports from Türkiye in 2025 were 8 t.',
    ]);
    expect(texts(blockFindings(rows, { ...one, flow: 'export' }))).toEqual([
      'Germany was the largest EU origin in 2025 with 5 t.',
      'Exports by Germany to Türkiye in Jan–Sep 2026 changed by 10.0% compared with Jan–Sep 2025.',
      'Total exports to Türkiye in 2025 were 8 t.',
    ]);
  });

  test('of a block with shares, in euros', () => {
    const rows: Row[] = [
      partner('China', { y: 5e6, share_y: 0.971, share_ytd: 0.5, pct_ytd: 1 }),
      { kind: 'watch', name: 'Oman', y: 9e6, share_y: 0.02, share_ytd: 0.5, pct_ytd: null },
      { kind: 'total', name: 'Total', y: 14e6, ytd_current: 1e6 },
    ];
    // The most that a block can have: five.
    expect(
      texts(blockFindings(rows, { ...context, measure: 'value_eur', flow: 'export' })),
    ).toEqual([
      'China was the largest named destination outside the EU in 2025 with €5,000 thousand.',
      'The share of China was 97.1% in 2025 and 50.0% in Jan–Sep 2026.',
      'Exports to China in Jan–Sep 2026 changed by 100.0% compared with Jan–Sep 2025.',
      'Total exports to countries outside the EU in 2025 were €14,000 thousand.',
      'Total exports to countries outside the EU in Jan–Sep 2026 were €1,000 thousand.',
    ]);
  });

  test('name no largest partner when two look the same, or when it is shown as 0', () => {
    const euros: Context = { ...context, measure: 'value_eur' };
    expect(blockFindings([partner('A', { y: 5.4 }), partner('B', { y: 5.1 })], context)).toEqual(
      [],
    );
    expect(blockFindings([partner('A', { y: 499 })], euros)).toEqual([]);
    expect(blockFindings([partner('A', { y: 501 })], euros)).toHaveLength(1);
    // Two equal amounts further down don't matter.
    const rows = [partner('A', { y: 1 }), partner('B', { y: 1 }), partner('C', { y: 9 })];
    expect(texts(blockFindings(rows, context))).toEqual([
      'C was the largest named supplier outside the EU in 2025 with 9 t.',
    ]);
  });

  test('of shares need both shares', () => {
    const rows = [partner('China', { y: 5, share_y: 1, share_ytd: null })];
    expect(blockFindings(rows, context)).toHaveLength(1);
  });

  test('are left out without trade', () => {
    const empty: Row[] = [
      { kind: 'rest', name: 'Rest of world', y: null, ytd_current: null },
      { kind: 'total', name: 'Total', y: null, ytd_current: 0.3, pct_ytd: null },
    ];
    expect(blockFindings(empty, context)).toEqual([]);
    expect(totalsFindings(empty, context)).toEqual([]);
    expect(blockFindings([], context)).toEqual([]);
    expect(trendFindings([], context)).toEqual([]);
    expect(detailFindings([], context)).toEqual([]);
    expect(focusFindings([], context)).toEqual([]);
  });

  test('of the totals of report F name each total', () => {
    const row = (code: string, y: number, ytd_current: number) => ({
      kind: 'total',
      code,
      name: code,
      y,
      ytd_current,
      pct_year: 0.1,
      pct_ytd: 0.2,
    });
    const rows = [row('extra_eu', 4, 1), row('intra_eu', 6, 2), row('all', 10, 3)];
    expect(texts(totalsFindings(rows, context))).toEqual([
      'Imports from countries outside the EU in 2025 were 4 t, a change of 10.0% compared with 2024.',
      'Imports from EU countries in 2025 were 6 t, a change of 10.0% compared with 2024.',
      'Total imports, inside and outside the EU, in 2025 were 10 t, a change of 10.0% compared with 2024.',
      'Total imports, inside and outside the EU, in Jan–Sep 2026 were 3 t, a change of 20.0% compared with Jan–Sep 2025.',
    ]);
    // Given to the wrong function, no total is taken for the whole.
    expect(blockFindings(rows, context)).toEqual([]);
  });

  test('of a trend compare the same months', () => {
    const row = (period: string, kind: string, code: string | null, amount: number | null) => ({
      section: period.length > 4 ? 'month' : 'ytd',
      period,
      kind,
      code,
      name: code,
      amount,
    });
    const rows = [
      row('2026-01', 'partner', 'A', 1),
      row('2025', 'partner', 'A', 30),
      row('2025', 'partner', 'C', 0.2),
      row('2025', 'total', null, 40),
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((code, n) => row('2026', 'partner', code, 20 - n)),
      row('2026', 'total', null, 27),
    ];
    expect(texts(trendFindings(rows, context))).toEqual([
      'Total imports from countries outside the EU in Jan–Sep 2026 were 27 t, after 40 t in Jan–Sep 2025.',
      'Imports from A in Jan–Sep 2026 were 20 t, after 30 t in Jan–Sep 2025.',
      'Imports from B in Jan–Sep 2026 were 19 t.',
      'Imports from C in Jan–Sep 2026 were 18 t.',
      'Imports from D in Jan–Sep 2026 were 17 t.',
    ]);
  });

  describe('of a partner and product', () => {
    const china: Context = { ...context, trade: { partner: 'China' } };
    const months = (amounts: (number | null)[]): Row[] =>
      amounts.map((qty_tonnes, index) => ({
        period: `${String(2025 + Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`,
        qty_tonnes,
      }));
    const counting = Array.from({ length: 14 }, (_, index) => (index === 4 ? 99 : index));

    test('the latest month, one year earlier, and the highest', () => {
      expect(texts(detailFindings(months(counting), china))).toEqual([
        'Imports from China in Feb 2026 were 13 t.',
        'Imports from China in Feb 2025, one year earlier, were 1 t.',
        'The highest month since Jan 2025 was May 2025 with 99 t.',
      ]);
    });

    test('without trade in the latest month, or one year earlier', () => {
      expect(texts(detailFindings(months([...counting.slice(0, 13), null]), china))).toEqual([
        'No imports from China were recorded in Feb 2026.',
        'Imports from China in Feb 2025, one year earlier, were 1 t.',
        'The highest month since Jan 2025 was May 2025 with 99 t.',
      ]);
      const gap = counting.map((amount, index) => (index === 1 ? null : amount));
      expect(texts(detailFindings(months(gap), china))).toEqual([
        'Imports from China in Feb 2026 were 13 t.',
        'The highest month since Jan 2025 was May 2025 with 99 t.',
      ]);
    });

    test('with less than a year, two highest months, or amounts shown as 0', () => {
      expect(texts(detailFindings(months([7.1, 7.2, 3]), china))).toEqual([
        'Imports from China in Mar 2025 were 3 t.',
      ]);
      expect(detailFindings(months([0.1, 0.4, 0.2]), china)).toEqual([]);
    });
  });

  describe('of a country', () => {
    const norway: Context = { ...context, trade: { partner: 'Norway' } };

    test('the highest and lowest changes', () => {
      const rows: Row[] = [
        { name: 'Primary', pct_year: -0.3, pct_ytd: 0.1 },
        { name: 'Scrap', pct_year: 0.5, pct_ytd: 0.4 },
        { name: 'Wire', pct_year: -0.6, pct_ytd: null },
      ];
      expect(texts(focusFindings(rows, norway))).toEqual([
        'Of the percentage changes shown for 2025 compared with 2024, the highest is 50.0%, for imports of Scrap from Norway.',
        'Of the percentage changes shown for 2025 compared with 2024, the lowest is -60.0%, for imports of Wire from Norway.',
        'Of the percentage changes shown for Jan–Sep 2026 compared with Jan–Sep 2025, the highest is 40.0%, for imports of Scrap from Norway.',
        'Of the percentage changes shown for Jan–Sep 2026 compared with Jan–Sep 2025, the lowest is 10.0%, for imports of Primary from Norway.',
      ]);
    });

    test('trade that stopped, which has no percentage', () => {
      const rows: Row[] = [
        { name: 'Primary', y1: 10, y: 5, pct_year: -0.5 },
        { name: 'Wire', y1: 6800, y: null, ytd_prior: null, ytd_current: null, pct_year: null },
        { name: 'Foil', y1: 0.3, y: null, ytd_prior: 4, ytd_current: null, pct_year: null },
      ];
      const findings = focusFindings(rows, { ...norway, flow: 'export' });
      expect(texts(findings)).toEqual([
        'No exports of Foil to Norway were recorded in Jan–Sep 2026, after 4 t in Jan–Sep 2025.',
        'No exports of Wire to Norway were recorded in 2025, after 6,800 t in 2024.',
      ]);
      expect(findings[1]?.cells).toEqual([
        { row: 1, column: 'y' },
        { row: 1, column: 'y1' },
      ]);
    });

    test('at most five', () => {
      const rows = Array.from({ length: 9 }, (_, n) => ({ name: 'X', y1: n + 1, y: null }));
      expect(focusFindings(rows, norway)).toHaveLength(5);
    });

    test('no highest change when two look the same', () => {
      const rows: Row[] = [
        { name: 'Primary', pct_year: 0.1001 },
        { name: 'Scrap', pct_year: 0.1002 },
        { name: 'Wire', pct_year: -0.6 },
      ];
      expect(texts(focusFindings(rows, norway))).toEqual([
        'Of the percentage changes shown for 2025 compared with 2024, the lowest is -60.0%, for imports of Wire from Norway.',
      ]);
    });
  });
});
