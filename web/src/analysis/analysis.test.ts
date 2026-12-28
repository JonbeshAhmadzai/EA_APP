import { describe, expect, test } from 'vitest';
import {
  blockFindings,
  detailFindings,
  focusFindings,
  trendFindings,
  type Context,
} from './findings';
import { formatAmount, formatChange, formatShare } from './format';
import { labels, monthLabel, ytdName } from './labels';
import { bind, type Row } from './queries';

const context: Context = { latest: '2026-09', measure: 'qty_tonnes', flow: 'import' };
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

describe('findings', () => {
  test('of a block of partners', () => {
    const findings = blockFindings(block, context, 'supplier');
    expect(texts(findings)).toEqual([
      'Türkiye was the largest supplier in 2025 with 222,655 t.',
      'For Türkiye, imports in Jan–Sep 2026 changed by -5.4% compared with Jan–Sep 2025.',
      'Total imports in 2025 were 1,122,655 t, a change of -0.7% compared with 2024.',
      'Total imports in Jan–Sep 2026 were 162,135 t.',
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

  test('of a block with shares, in euros', () => {
    const rows: Row[] = [
      { kind: 'partner', name: 'China', y: 5e6, share_y: 0.971, share_ytd: 0.5, pct_ytd: null },
      { kind: 'watch', name: 'Oman', y: 9e6, share_y: 0.02, share_ytd: 0.5, pct_ytd: null },
    ];
    const euros: Context = { ...context, measure: 'value_eur', flow: 'export' };
    expect(texts(blockFindings(rows, euros, 'destination'))).toEqual([
      'China was the largest destination in 2025 with €5,000 thousand.',
      'The share of China was 97.1% in 2025 and 50.0% in Jan–Sep 2026.',
    ]);
  });

  test('are left out without trade', () => {
    const empty: Row[] = [
      { kind: 'rest', name: 'Rest of world', y: null, ytd_current: null },
      { kind: 'total', name: 'Total', y: null, ytd_current: null },
    ];
    expect(blockFindings(empty, context, 'supplier')).toEqual([]);
    expect(blockFindings([], context, 'supplier')).toEqual([]);
    expect(trendFindings([], context)).toEqual([]);
    expect(detailFindings([], context)).toEqual([]);
    expect(focusFindings([], context)).toEqual([]);
  });

  test('of a trend compare the same months', () => {
    const row = (period: string, kind: string, code: string | null, amount: number | null) => ({
      section: period.length > 4 ? 'month' : 'ytd',
      period,
      kind,
      code,
      name: code === 'CH' ? 'Switzerland' : 'Türkiye',
      amount,
    });
    const rows = [
      row('2026-01', 'partner', 'TR', 1),
      row('2025', 'partner', 'TR', 30),
      row('2025', 'total', null, 40),
      row('2026', 'partner', 'TR', 20),
      row('2026', 'partner', 'CH', 7),
      row('2026', 'total', null, 27),
    ];
    expect(texts(trendFindings(rows, context))).toEqual([
      'Total imports in Jan–Sep 2026 were 27 t, after 40 t in Jan–Sep 2025.',
      'Imports from Türkiye in Jan–Sep 2026 were 20 t, after 30 t in Jan–Sep 2025.',
      'Imports from Switzerland in Jan–Sep 2026 were 7 t.',
    ]);
  });

  test('of a partner and product', () => {
    const rows = Array.from({ length: 14 }, (_, index) => ({
      period: `${String(2025 + Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`,
      qty_tonnes: index === 4 ? 99 : index,
    }));
    expect(texts(detailFindings(rows, context))).toEqual([
      'Imports in Feb 2026 were 13 t.',
      'One year earlier, imports in Feb 2025 were 1 t.',
      'The highest month was May 2025 with 99 t.',
    ]);
  });

  test('of a country name the largest changes', () => {
    const rows: Row[] = [
      { name: 'Primary', pct_year: -0.3, pct_ytd: 0.1 },
      { name: 'Scrap', pct_year: 0.5, pct_ytd: 0.4 },
      { name: 'Wire', pct_year: -0.6, pct_ytd: null },
    ];
    expect(texts(focusFindings(rows, context))).toEqual([
      'Imports of Scrap had the largest increase in 2025 compared with 2024: 50.0%.',
      'Imports of Wire had the largest decrease in 2025 compared with 2024: -60.0%.',
      'Imports of Scrap had the largest increase in Jan–Sep 2026 compared with Jan–Sep 2025: 40.0%.',
    ]);
  });
});
