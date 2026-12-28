import { describe, expect, test } from 'vitest';
import type { Row } from '../analysis/queries';
import {
  destinationsBlock,
  detailBlock,
  focusBlock,
  shareBlocks,
  summaryBlock,
  totalsBlock,
  trendBlock,
  type BlockTable,
} from './build';

const settings = { latest: '2026-09', measure: 'qty_tonnes', flow: 'import' } as const;
const euros = { ...settings, measure: 'value_eur' } as const;

/** Every period has its own figure, so a swapped column shows. */
const row = (kind: string, name: string, n: number, more: Row = {}): Row => ({
  kind,
  code: name,
  name,
  y2: n + 1000,
  y1: n + 2000,
  y: n + 3000,
  ytd_prior: n + 4000,
  ytd_current: n + 5000,
  pct_year: n / 100,
  pct_ytd: -n / 100,
  ...more,
});
const headers = (table: BlockTable | undefined) => table?.columns.map((column) => column.header);
const lines = (table: BlockTable | undefined) =>
  table?.rows.map((line) => [line.name, ...line.cells.map((cell) => cell.text)]);

/** Every cell says which figure it shows. */
function expectSources(table: BlockTable | undefined, rows: Row[], show: (n: number) => string) {
  for (const { cells } of table?.rows ?? []) {
    for (const { text, from } of cells) {
      const value = rows[from.row]?.[from.column];
      if (typeof value === 'number' && !/pct|share/.test(from.column))
        expect(text).toBe(show(value));
    }
  }
}
const whole = (n: number) => Math.round(n).toLocaleString('en-GB');

const ranked = [
  row('partner', 'A', 7),
  row('partner', 'B', 5),
  row('rest', 'Rest', 3),
  row('total', 'Total', 1),
];
const PERIODS = ['2023', '2024', '2025', 'Jan–Sep 2025', 'Jan–Sep 2026'];

test('reports A and F', () => {
  const block = summaryBlock(ranked, settings, { id: 'x', title: 'X', partners: 'intra_eu' });
  const [table] = block.tables;
  expect(headers(table)).toEqual([...PERIODS, '2025 vs 2024 %', 'Jan–Sep 2026 vs 2025 %']);
  expect(lines(table)?.[0]).toEqual([
    'A',
    '1,007',
    '2,007',
    '3,007',
    '4,007',
    '5,007',
    '7.0%',
    '-7.0%',
  ]);
  expect(table?.rows.map(({ kind }) => kind)).toEqual([undefined, undefined, 'rest', 'total']);
  expectSources(table, ranked, whole);
  // Only the partners, not the rest or the total.
  expect(block.chart?.spec).toEqual({
    type: 'columns',
    measure: 'qty_tonnes',
    categories: ['A', 'B'],
    series: [
      { name: '2025', values: [3007, 3005] },
      { name: 'Jan–Sep 2025', values: [4007, 4005] },
      { name: 'Jan–Sep 2026', values: [5007, 5005] },
    ],
  });
  expect(block.findings[0]?.text).toContain('in the EU');
});

test('report F’s totals have no chart, and an own sentence each', () => {
  const rows = ['extra_eu', 'intra_eu', 'all'].map((code, n) => row('total', code, n, { code }));
  const block = totalsBlock(rows, settings);
  expect(lines(block.tables[0])?.map(([name]) => name)).toEqual(['extra_eu', 'intra_eu', 'all']);
  expect(block.chart).toBeUndefined();
  expect(block.findings).toHaveLength(4);
});

test('report B', () => {
  const amounts: Record<string, number> = { A: 1, B: 2, Rest: 4, Total: 7 };
  const rows = [
    ...['2025-12', '2026-01', '2026-02'].map((period) => ['month', period]),
    ...['2025', '2026'].map((period) => ['ytd', period]),
  ].flatMap(([section = '', period = ''], n) =>
    ['A', 'B', 'Rest', 'Total'].map((name): Row => ({
      section,
      period,
      kind: name === 'Rest' ? 'rest' : name === 'Total' ? 'total' : 'partner',
      code: name.length === 1 ? name : null,
      name,
      amount: (amounts[name] ?? 0) + n * 10,
    })),
  );
  const block = trendBlock(rows, settings, { title: 'X', codes: '1', partners: 'extra_eu' });
  const [months, years] = block.tables;
  expect(headers(months)).toEqual(['A', 'B', 'Rest', 'Total']);
  expect(lines(months)).toEqual([
    ['Dec', '1', '2', '4', '7'],
    ['2026'],
    ['Jan', '11', '12', '14', '17'],
    ['Feb', '21', '22', '24', '27'],
  ]);
  expect(headers(years)).toEqual(['Jan–Sep 2025', 'Jan–Sep 2026']);
  expect(lines(years)).toEqual([
    ['A', '31', '41'],
    ['B', '32', '42'],
    ['Rest', '34', '44'],
    ['Total', '37', '47'],
  ]);
  for (const table of block.tables) expectSources(table, rows, whole);
  expect(block.chart?.spec).toMatchObject({
    categories: ['Dec 2025', 'Jan 2026', 'Feb 2026'],
    series: [
      { name: 'A', values: [1, 11, 21] },
      { name: 'B', values: [2, 12, 22] },
    ],
  });
});

describe('report C', () => {
  const rows: Row[] = [
    {
      period: '2026-08',
      qty_tonnes: 10,
      value_eur: 20_000,
      eur_per_tonne: 2000,
      average_12_months: 6,
    },
    {
      period: '2026-09',
      qty_tonnes: null,
      value_eur: null,
      eur_per_tonne: null,
      average_12_months: 5,
    },
  ];
  const block = { title: 'X', codes: '1', partner: 'China' };

  test('shows both measures, and the price on request', () => {
    const [table] = detailBlock(rows, settings, { ...block, price: true }).tables;
    expect(headers(table)).toEqual(['Tonnes', '€ thousand', '€/t']);
    expect(lines(table)).toEqual([
      ['Aug 2026', '10', '20', '2,000'],
      ['Sep 2026', '–', '–', '–'],
    ]);
    expect(headers(detailBlock(rows, settings, { ...block, price: false }).tables[0])).toHaveLength(
      2,
    );
  });

  test('draws the chosen measure with its average', () => {
    const spec = (chosen: typeof settings | typeof euros) =>
      detailBlock(rows, chosen, { ...block, price: false }).chart?.spec;
    expect(spec(settings)).toMatchObject({
      monthly: { name: 'Tonnes', values: [10, null] },
      average: { name: '12-month average', values: [6, 5] },
    });
    expect(spec(euros)).toMatchObject({ monthly: { name: '€ thousand', values: [20_000, null] } });
  });
});

test('report D', () => {
  const share = (share_y: number, share_ytd: number, watched = false) => ({
    share_y,
    share_ytd,
    watched,
  });
  const rows = [
    row('partner', 'A', 7, { block: '7606 1', charted: true, ...share(0.6, 0.3) }),
    row('watch', 'Oman', 5, { block: '7606 1', charted: true, ...share(0.1, 0.2, true) }),
    row('rest', 'Rest', 3, { block: '7606 1', ...share(0.3, 0.5) }),
    row('total', 'Total', 1, { block: '7606 1', others_y: 0.3, others_ytd: 0.5, ...share(1, 1) }),
    row('total', 'Total', 9, { block: '7606 2', ...share(1, 1) }),
  ];
  const blocks = shareBlocks(rows, settings, (code) => `about ${code}`, 'extra_eu');
  expect(blocks.map(({ title, codes }) => [title, codes])).toEqual([
    ['7606 1', 'about 7606 1'],
    ['7606 2', 'about 7606 2'],
  ]);
  const [table] = blocks[0]?.tables ?? [];
  expect(headers(table)).toEqual([
    '2025',
    'Jan–Sep 2025',
    'Jan–Sep 2026',
    'Jan–Sep 2026 vs 2025 %',
    'Share 2025 %',
    'Share Jan–Sep 2026 %',
  ]);
  expect(lines(table)?.[0]).toEqual(['A', '3,007', '4,007', '5,007', '-7.0%', '60.0%', '30.0%']);
  expect(table?.rows.map(({ watched }) => watched)).toEqual([false, true, false, false]);
  const spec = blocks[0]?.chart?.spec;
  expect(spec).toMatchObject({
    categories: ['2025', 'Jan–Sep 2026'],
    series: [
      { name: 'A', values: [0.6, 0.3] },
      { name: 'Oman', values: [0.1, 0.2] },
    ],
  });
  expect(spec?.type === 'shares' ? spec.rest.values : []).toEqual([0.3, 0.5]);
});

test('report E draws the full year, in the chosen measure', () => {
  const rows = [
    row('reporter', 'Germany', 7),
    row('rest', 'Rest of EU', 3),
    row('total', 'EU27 total', 1),
  ];
  const block = destinationsBlock(rows, euros, { title: 'X', codes: '1', partner: 'Türkiye' });
  expect(headers(block.tables[0])).toEqual([...PERIODS, 'Jan–Sep 2026 vs 2025 %']);
  expect(lines(block.tables[0])?.[0]).toEqual(['Germany', '1', '2', '3', '4', '5', '-7.0%']);
  expect(block.chart).toMatchObject({
    title: 'X, 2025, € thousand',
    spec: { measure: 'value_eur', categories: ['Germany'], values: [3007] },
  });
  expect(block.findings[0]?.text).toBe(
    'Germany was the largest EU destination in 2025 with €3 thousand.',
  );
});

test('report G links its rows, and has no sorted column', () => {
  const rows = [
    row('division', 'Wire', 7, { code: 'wire' }),
    row('division', 'Foil', 5, { code: 'foil' }),
  ];
  const [table] = focusBlock(rows, settings, { title: 'X', partner: 'Norway' }).tables;
  expect(table?.rows.map(({ link }) => link)).toEqual(['wire', 'foil']);
  expect(table?.columns.some(({ main }) => main)).toBe(false);
  expect(lines(table)?.[1]).toEqual([
    'Foil',
    '1,005',
    '2,005',
    '3,005',
    '4,005',
    '5,005',
    '5.0%',
    '-5.0%',
  ]);
});
