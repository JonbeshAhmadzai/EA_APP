/** Runs an analysis on the open file, and turns the answers into tables, charts and sentences. */
import type { Finding } from '../analysis/findings';
import {
  formatAmount,
  formatChange,
  formatShare,
  withUnit,
  type Measure,
} from '../analysis/format';
import type { Row, Value } from '../analysis/queries';
import type { BlockTable, ReportBlock } from '../report/build';
import { unit, type ChartSpec } from '../report/charts';
import type { AnalysisId, By, Options } from './analyses';
import type { QueryName } from './file';

export type Ask = (query: QueryName, parameters: Record<string, Value>) => Promise<Row[]>;

const number = (value: Value | undefined) => (typeof value === 'number' ? value : null);
const text = (value: Value | undefined) => (typeof value === 'string' ? value : '');

const largestFirst = (column: string) => (a: Row, b: Row) =>
  Number(a[column]) > Number(b[column]) ? -1 : 1;

/** Charts can't tell more lines or colours apart. */
const MOST_SERIES = 7;

const COUNTS = new Set(['partners', 'place', 'index_hhi', 'eur_per_tonne']);
/** A figure as the tables, the sentences and the Excel file show it. */
export function shown(value: Value | undefined, column: string, measure: Measure): string {
  if (typeof value === 'string') return value;
  const figure = number(value);
  if (column.startsWith('pct_')) return formatChange(figure);
  if (column.startsWith('share_')) return formatShare(figure);
  return formatAmount(figure, COUNTS.has(column) ? 'qty_tonnes' : measure);
}

const NOUNS: Record<By, { one: string; many: string }> = {
  partner: { one: 'Partner', many: 'partners' },
  product: { one: 'Product', many: 'products' },
  reporter: { one: 'EU country', many: 'EU countries' },
};
const flowName = (flow: string) => (flow === '2' ? 'exports' : 'imports');
const flowTitle = (flow: string) => (flow === '2' ? 'Exports' : 'Imports');

interface Settings {
  options: Options;
  /** What the period of an analysis is called. */
  labelOf: (first: string) => string;
}

/** The code of a product, with its description when the person wants it. */
function nameOf(row: Row, by: string, { descriptions }: Options): string {
  const name = text(row.name);
  if (by !== 'product' || row.kind !== 'item') return name;
  return descriptions && name ? `${text(row.code)} ${name}` : text(row.code);
}
/** Short, for charts. */
const shortName = (row: Row, by: string) =>
  by === 'product' && row.kind === 'item' ? text(row.code) : text(row.name);

const kindOf = (row: Row) => (row.kind === 'rest' || row.kind === 'total' ? row.kind : undefined);

interface Line {
  id: string;
  /** The rows of one line by period. */
  cells: Map<string, number>;
  index: number;
}
/** The rows of table.sql have one period each. A line of the report has all of them. */
function linesOf(rows: Row[]): Line[] {
  const lines = new Map<string, Line>();
  rows.forEach((row, index) => {
    const id = [row.kind, row.place, row.code].join(' ');
    const line = lines.get(id) ?? { id, cells: new Map<string, number>(), index };
    line.cells.set(text(row.period), index);
    // The newest names the line.
    line.index = index;
    lines.set(id, line);
  });
  return [...lines.values()];
}
const periodsIn = (rows: Row[]) =>
  [...new Map(rows.map((row) => [text(row.period), text(row.label)]))].map(([first, label]) => ({
    first,
    label,
  }));

interface Column {
  id: string;
  header: string;
  /** Which column of the answer, in which period. */
  column: string;
  period: string;
  gap?: boolean;
  main?: boolean;
}

function lineTable(
  rows: Row[],
  by: By,
  columns: Column[],
  caption: string,
  options: Options,
): BlockTable {
  return {
    caption,
    nameHeader: NOUNS[by].one,
    columns: columns.map(({ id, header, gap, main }) => ({ id, header, gap, main })),
    rows: linesOf(rows).map(({ id, cells, index }) => ({
      id,
      name: nameOf(rows[index] ?? {}, by, options),
      kind: kindOf(rows[index] ?? {}),
      cells: columns.map(({ column, period }) => {
        const row = cells.get(period) ?? index;
        return {
          text: shown(rows[row]?.[column], column, options.measure),
          from: { row, column },
        };
      }),
    })),
  };
}

/** A line of the table for every period, for the figures of one column. */
function seriesOf(rows: Row[], by: By, column: string, which: (row: Row) => boolean) {
  const periods = periodsIn(rows);
  return linesOf(rows)
    .filter(({ index }) => which(rows[index] ?? {}))
    .map(({ cells, index }) => ({
      name: shortName(rows[index] ?? {}, by),
      values: periods.map(({ first }) => number(rows[cells.get(first) ?? -1]?.[column])),
    }));
}
const isItem = (row: Row) => row.kind === 'item';

/** Sentences only quote cells of their block. */
class Quoter {
  readonly findings: Finding[] = [];
  private readonly rows: Row[];
  private readonly measure: Measure;
  constructor(rows: Row[], measure: Measure) {
    this.rows = rows;
    this.measure = measure;
  }
  /** `write` returns nothing when there is nothing to say. */
  add(write: (quote: (row: Row, column: string) => string) => string | undefined) {
    const cells: Finding['cells'] = [];
    const sentence = write((row, column) => {
      cells.push({ row: this.rows.indexOf(row), column });
      const written = shown(row[column], column, this.measure);
      return /^(amount|before|imports|exports|balance)/.test(column)
        ? withUnit(written, this.measure)
        : column === 'eur_per_tonne'
          ? `€${written}`
          : written;
    });
    if (sentence) this.findings.push({ text: sentence, cells });
  }
}

const lastOf = (rows: Row[], kind: string, last: string) =>
  rows.filter((row) => row.kind === kind && row.period === last);

const changeText = (quoted: string) => `, a change of ${quoted} from a year earlier`;

const parametersOf = (options: Options): Record<string, Value> => ({
  level: options.level,
  flow: options.flow,
  reporter: options.reporter,
  partners: options.partners.join('\u001f') || 'all',
  products: options.products.join() || 'all',
  measure: options.measure,
  kind: options.kind,
  first: options.first,
  last: options.last,
  top_n: options.top,
  by: options.by,
  sort: 'amount',
  partner: options.partner,
  rows: options.rows,
  columns: options.columns,
  top_columns: 8,
});

/** The largest partners, products or reporters. */
async function ranking(ask: Ask, { options }: Settings, by: By): Promise<ReportBlock[]> {
  const rows = await ask('table', { ...parametersOf(options), by });
  if (!rows.length) return [];
  const { measure, last, flow } = options;
  const periods = periodsIn(rows);
  const label = periods.at(-1)?.label ?? '';
  const title = `Top ${NOUNS[by].many}: ${flowName(flow)}`;
  const columns: Column[] = [
    ...periods.map(({ first, label: header }) => ({
      id: first,
      header,
      column: 'amount',
      period: first,
      main: first === last,
    })),
    {
      id: 'pct_year',
      header: `${label}, change from a year earlier`,
      column: 'pct_year',
      period: last,
      gap: true,
    },
    ...(periods.length > 2
      ? [
          {
            id: 'pct_span',
            header: `Change from ${periods[0]?.label ?? ''}`,
            column: 'pct_span',
            period: last,
          },
        ]
      : []),
    {
      id: 'share_total',
      header: `Share of ${label}`,
      column: 'share_total',
      period: last,
      gap: true,
    },
  ];
  const quoter = new Quoter(rows, measure);
  const [total] = lastOf(rows, 'total', last);
  const [largest, second] = lastOf(rows, 'item', last);
  if (total && number(total.amount)) {
    quoter.add(
      (quote) =>
        `In ${label}, ${flowName(flow)} were ${quote(total, 'amount')}${number(total.pct_year) === null ? '' : changeText(quote(total, 'pct_year'))}.`,
    );
    if (largest && number(largest.amount) && largest.amount !== second?.amount)
      quoter.add(
        (quote) =>
          `${shortName(largest, by)} is the largest with ${quote(largest, 'amount')}, ${quote(largest, 'share_total')} of the total.`,
      );
  }
  const recent = periods.slice(-3);
  return [
    {
      id: `top-${by}`,
      title,
      rows,
      tables: [lineTable(rows, by, columns, title, options)],
      chart: {
        title: `${title}, ${unit(measure)}`,
        spec: {
          type: 'columns',
          measure,
          categories: seriesOf(rows, by, 'amount', isItem).map(({ name }) => name),
          series: recent.map(({ first, label: name }) => ({
            name,
            values: lastOf(rows, 'item', first).map((row) => number(row.amount)),
          })),
          rest: number(lastOf(rows, 'rest', last)[0]?.amount),
        },
      },
      findings: quoter.findings,
    },
  ];
}

async function shares(ask: Ask, { options }: Settings): Promise<ReportBlock[]> {
  const { by, flow, last, top, measure } = options;
  const parameters = parametersOf(options);
  const [rows, few] = await Promise.all([
    ask('table', parameters),
    // The bars have room for fewer names. The others must then be in "All others".
    top > MOST_SERIES ? ask('table', { ...parameters, top_n: MOST_SERIES }) : undefined,
  ]);
  if (!rows.length) return [];
  const periods = periodsIn(rows);
  const label = periods.at(-1)?.label ?? '';
  const title = `Share of ${NOUNS[by].many}: ${flowName(flow)}`;
  const columns: Column[] = [
    ...periods.map(({ first, label: header }) => ({
      id: first,
      header,
      column: 'share_total',
      period: first,
      main: first === last,
    })),
    {
      id: 'share_points',
      header: `${label}, percentage points from a year earlier`,
      column: 'share_points',
      period: last,
      gap: true,
    },
    {
      id: 'amount',
      header: `${label}, ${unit(measure)}`,
      column: 'amount',
      period: last,
      gap: true,
    },
  ];
  const quoter = new Quoter(rows, measure);
  const items = lastOf(rows, 'item', last);
  const gain = items
    .filter((row) => (number(row.share_points) ?? 0) > 0)
    .toSorted(largestFirst('share_points'))[0];
  const loss = items
    .filter((row) => (number(row.share_points) ?? 0) < 0)
    .toSorted(largestFirst('share_points'))
    .at(-1);
  for (const [row, verb] of [
    [gain, 'gained'],
    [loss, 'lost'],
  ] as const)
    if (row)
      quoter.add(
        (quote) =>
          `Of the largest, ${shortName(row, by)} ${verb} the most share: now ${quote(row, 'share_total')}, a change of ${quote(row, 'share_points').replace('%', ' points')} from a year earlier.`,
      );
  const drawn = few ?? rows;
  const [rest] = seriesOf(drawn, by, 'share_total', (row) => row.kind === 'rest');
  return [
    {
      id: 'share',
      title,
      rows,
      tables: [lineTable(rows, by, columns, title, options)],
      chart: {
        title,
        spec: {
          type: 'shares',
          categories: periods.map(({ label: name }) => name),
          series: seriesOf(drawn, by, 'share_total', isItem),
          rest: rest ?? { name: 'All others', values: periods.map(() => null) },
        },
      },
      findings: quoter.findings,
    },
  ];
}

const SORTS = [
  { sort: 'increase', title: 'Largest increases' },
  { sort: 'decrease', title: 'Largest decreases' },
  { sort: 'growth', title: 'Fastest growth in percent' },
] as const;

async function growth(
  ask: Ask,
  { options, labelOf }: Settings,
  by: By,
  sorts: readonly (typeof SORTS)[number][] = SORTS,
): Promise<ReportBlock[]> {
  const { last, measure, flow } = options;
  const label = labelOf(last);
  const blocks = await Promise.all(
    sorts.map(async ({ sort, title: start }): Promise<ReportBlock | undefined> => {
      const rows = await ask('table', { ...parametersOf(options), by, sort });
      const items = lastOf(rows, 'item', last);
      if (!items.length || items.every((row) => number(row.amount_change) === null))
        return undefined;
      const title = `${start}: ${flowName(flow)} by ${NOUNS[by].one.replace(/^P/, 'p')}`;
      const columns: Column[] = [
        {
          id: 'amount',
          header: `${label}, ${unit(measure)}`,
          column: 'amount',
          period: last,
          main: sort !== 'growth',
        },
        {
          id: 'amount_change',
          header: `Change from a year earlier, ${unit(measure)}`,
          column: 'amount_change',
          period: last,
        },
        {
          id: 'pct_year',
          header: 'Change in percent',
          column: 'pct_year',
          period: last,
          main: sort === 'growth',
        },
        {
          id: 'pct_points',
          header: 'Part of the total’s growth',
          column: 'pct_points',
          period: last,
          gap: true,
        },
        ...(items.some((row) => number(row.pct_per_year) !== null)
          ? [
              {
                id: 'pct_per_year',
                header: `Per year since ${labelOf(options.first)}`,
                column: 'pct_per_year',
                period: last,
              },
            ]
          : []),
      ];
      const quoter = new Quoter(rows, measure);
      const [most] = items;
      if (most)
        quoter.add((quote) =>
          sort === 'growth'
            ? `${shortName(most, by)} grew the fastest: ${quote(most, 'pct_year')} from a year earlier. Below 1% of the total isn’t ranked.`
            : `${shortName(most, by)} ${sort === 'increase' ? 'grew' : 'fell'} the most, by ${quote(most, 'amount_change').replace('-', '')} from a year earlier.`,
        );
      return {
        id: `growth-${sort}`,
        title,
        rows,
        tables: [lineTable(rows, by, columns, title, options)],
        ...(sort === 'increase' && {
          chart: {
            title: `${title}, ${unit(measure)}`,
            spec: {
              type: 'bars' as const,
              measure,
              categories: items.map((row) => shortName(row, by)),
              values: items.map((row) => number(row.amount_change)),
            },
          },
        }),
        findings: quoter.findings,
      };
    }),
  );
  return blocks.filter((block) => block !== undefined);
}

/** The total, with a row for every period. */
async function development(ask: Ask, { options }: Settings): Promise<ReportBlock[]> {
  const rows = (await ask('table', { ...parametersOf(options), by: 'none', top_n: 0 })).filter(
    (row) => row.kind === 'total',
  );
  if (!rows.length) return [];
  const { measure, flow } = options;
  const title = `Total ${flowName(flow)}`;
  const columns = [
    { id: 'amount', header: unit(measure) === 'tonnes' ? 'Tonnes' : unit(measure) },
    { id: 'pct_year', header: 'Change from a year earlier' },
    ...(rows.some((row) => number(row.eur_per_tonne) !== null)
      ? [{ id: 'eur_per_tonne', header: '€ per tonne', gap: true }]
      : []),
  ];
  const quoter = new Quoter(rows, measure);
  const traded = rows.filter((row) => number(row.amount) !== null);
  const highest = traded.toSorted(largestFirst('amount'))[0];
  if (highest && traded.length > 2)
    quoter.add(
      (quote) => `The highest was ${text(highest.label)} with ${quote(highest, 'amount')}.`,
    );
  return [
    {
      id: 'total',
      title,
      rows,
      tables: [
        {
          caption: title,
          nameHeader: 'Period',
          columns,
          rows: rows.map((row, index) => ({
            id: text(row.period),
            name: text(row.label),
            cells: columns.map(({ id }) => ({
              text: shown(row[id], id, measure),
              from: { row: index, column: id },
            })),
          })),
        },
      ],
      chart: {
        title: `${title}, ${unit(measure)}`,
        spec: {
          type: rows.length > 4 ? 'lines' : 'columns',
          measure,
          categories: rows.map((row) => text(row.label)),
          series: [{ name: flowTitle(flow), values: rows.map((row) => number(row.amount)) }],
        },
      },
      findings: quoter.findings,
    },
  ];
}

/** Periods in rows, and the largest partners or products in columns. */
async function trend(ask: Ask, settings: Settings): Promise<ReportBlock[]> {
  const { options } = settings;
  const { by, flow, measure } = options;
  const [total, rows] = await Promise.all([
    development(ask, settings),
    ask('table', { ...parametersOf(options), top_n: MOST_SERIES }),
  ]);
  if (!rows.length) return total;
  const title = `The largest ${NOUNS[by].many}: ${flowName(flow)}`;
  const lines = linesOf(rows);
  return [
    ...total,
    {
      id: 'trend',
      title,
      rows,
      tables: [
        {
          caption: title,
          nameHeader: 'Period',
          columns: lines.map(({ id, index }) => ({
            id,
            header: shortName(rows[index] ?? {}, by),
            gap: rows[index]?.kind === 'total',
          })),
          rows: periodsIn(rows).map(({ first, label }) => ({
            id: first,
            name: label,
            cells: lines.map(({ cells }) => {
              const row = cells.get(first) ?? -1;
              return {
                text: shown(rows[row]?.amount, 'amount', measure),
                from: { row, column: 'amount' },
              };
            }),
          })),
        },
      ],
      chart: {
        title: `${title}, ${unit(measure)}`,
        spec: {
          type: 'lines',
          measure,
          categories: periodsIn(rows).map(({ label }) => label),
          series: seriesOf(rows, by, 'amount', isItem),
        },
      },
      findings: [],
    },
  ];
}

async function prices(ask: Ask, { options }: Settings): Promise<ReportBlock[]> {
  const { by, flow, last, measure } = options;
  const rows = await ask('table', parametersOf(options));
  if (!rows.length) return [];
  const periods = periodsIn(rows);
  const label = periods.at(-1)?.label ?? '';
  const title = `€ per tonne by ${NOUNS[by].one.replace(/^P/, 'p')}: ${flowName(flow)}`;
  const columns: Column[] = [
    ...periods.map(({ first, label: header }) => ({
      id: first,
      header,
      column: 'eur_per_tonne',
      period: first,
    })),
    {
      id: 'pct_price',
      header: `${label}, change from a year earlier`,
      column: 'pct_price',
      period: last,
      gap: true,
    },
    {
      id: 'amount',
      header: `${label}, ${unit(measure)}`,
      column: 'amount',
      period: last,
      gap: true,
      main: true,
    },
  ];
  const quoter = new Quoter(rows, measure);
  const [total] = lastOf(rows, 'total', last);
  if (total && number(total.eur_per_tonne) !== null)
    quoter.add(
      (quote) =>
        `The average in ${label} is ${quote(total, 'eur_per_tonne')} per tonne${number(total.pct_price) === null ? '' : changeText(quote(total, 'pct_price'))}.`,
    );
  return [
    {
      id: 'price',
      title,
      rows,
      tables: [lineTable(rows, by, columns, title, options)],
      chart: {
        title,
        spec: {
          type: 'columns',
          measure: 'eur_per_tonne',
          categories: seriesOf(rows, by, 'amount', isItem).map(({ name }) => name),
          series: periods.slice(-3).map(({ first, label: name }) => ({
            name,
            values: lastOf(rows, 'item', first).map((row) => number(row.eur_per_tonne)),
          })),
        },
      },
      findings: quoter.findings,
    },
  ];
}

async function balances(
  ask: Ask,
  { options, labelOf }: Settings,
  sides: readonly ('none' | 'partner' | 'product')[],
): Promise<ReportBlock[]> {
  const { measure, last } = options;
  const blocks = await Promise.all(
    sides.map(async (by): Promise<ReportBlock | undefined> => {
      const rows = await ask('balance', { ...parametersOf(options), by });
      if (!rows.some((row) => number(row.balance) !== null)) return undefined;
      const title =
        by === 'none'
          ? 'Imports against exports'
          : `Imports against exports by ${NOUNS[by].one.toLowerCase()}, ${labelOf(last)}`;
      const columns = [
        { id: 'imports', header: 'Imports' },
        { id: 'exports', header: 'Exports' },
        { id: 'balance', header: 'Balance: exports less imports', gap: true },
        { id: 'share_covered', header: 'Exports as part of imports' },
      ];
      const quoter = new Quoter(rows, measure);
      const newest = by === 'none' ? rows.at(-1) : undefined;
      const surplus = number(newest?.balance);
      if (newest && surplus)
        quoter.add(
          (quote) =>
            `In ${text(newest.label)}, imports were ${quote(newest, 'imports')} and exports ${quote(newest, 'exports')}: a ${surplus > 0 ? 'surplus' : 'deficit'} of ${quote(newest, 'balance').replace('-', '')}.`,
        );
      const drawn = rows.filter(isItem);
      const spec: ChartSpec = {
        type: by === 'none' && drawn.length > 4 ? 'lines' : 'columns',
        measure,
        categories: drawn.map((row) => shortName(row, by)),
        series: [
          { name: 'Imports', values: drawn.map((row) => number(row.imports)) },
          { name: 'Exports', values: drawn.map((row) => number(row.exports)) },
        ],
      };
      return {
        id: `balance-${by}`,
        title,
        rows,
        tables: [
          {
            caption: title,
            nameHeader: by === 'none' ? 'Period' : NOUNS[by].one,
            columns,
            rows: rows.map((row, index) => ({
              id: String(index),
              name: nameOf(row, by, options),
              kind: kindOf(row),
              cells: columns.map(({ id }) => ({
                text: shown(row[id], id, measure),
                from: { row: index, column: id },
              })),
            })),
          },
        ],
        chart: { title: `${title}, ${unit(measure)}`, spec },
        findings: quoter.findings,
      };
    }),
  );
  return blocks.filter((block) => block !== undefined);
}

async function country(ask: Ask, settings: Settings, flows: string[]): Promise<ReportBlock[]> {
  const { labelOf } = settings;
  const options = { ...settings.options, products: [] };
  const { measure, last, partner } = options;
  const label = labelOf(last);
  const own = { options: { ...options, partners: [partner] }, labelOf };
  const time = flows.length > 1 ? await balances(ask, own, ['none']) : await development(ask, own);
  const blocks = await Promise.all(
    flows.map(async (flow): Promise<ReportBlock | undefined> => {
      const rows = await ask('focus', { ...parametersOf(options), flow, partners: 'all' });
      const total = rows.find((row) => row.kind === 'total');
      if (!total || !(number(total.amount) ?? number(total.before))) return undefined;
      const title = `${flowTitle(flow)}: products`;
      const columns = [
        { id: 'before', header: 'A year earlier' },
        { id: 'amount', header: label, main: true },
        { id: 'pct_year', header: 'Change' },
        { id: 'share_partner', header: 'Part of this country’s trade', gap: true },
        { id: 'share_market', header: 'Share among all countries', gap: true },
        { id: 'place', header: 'Place among all countries' },
      ];
      const quoter = new Quoter(rows, measure);
      if (number(total.amount))
        quoter.add(
          (quote) =>
            `In ${label}, ${flowName(flow)} were ${quote(total, 'amount')}, ${quote(total, 'share_market')} of all countries in the file. That is place ${quote(total, 'place')}.`,
        );
      const items = rows.filter(isItem);
      return {
        id: `focus-${flow}`,
        title,
        rows,
        tables: [
          {
            caption: title,
            nameHeader: 'Product',
            columns,
            rows: rows.map((row, index) => ({
              id: String(index),
              name: nameOf(row, 'product', options),
              kind: kindOf(row),
              cells: columns.map(({ id }) => ({
                text: shown(row[id], id, measure),
                from: { row: index, column: id },
              })),
            })),
          },
        ],
        chart: {
          title: `${title}, ${label}, ${unit(measure)}`,
          spec: {
            type: 'bars',
            measure,
            categories: items.map((row) => text(row.code)),
            values: items.map((row) => number(row.amount)),
          },
        },
        findings: quoter.findings,
      };
    }),
  );
  return [...time, ...blocks.filter((block) => block !== undefined)];
}

const SIDES = {
  partner: 'Partner',
  product: 'Product',
  reporter: 'Reporter',
  period: 'Period',
  flow: 'Flow',
};
const SHOWN = {
  amount: '',
  share_row: ', in % of each row',
  share_column: ', in % of each column',
  share_all: ', in % of the total',
};

async function pivot(ask: Ask, { options, labelOf }: Settings): Promise<ReportBlock[]> {
  const rows = await ask('pivot', parametersOf(options));
  if (!rows.some((row) => number(row.amount) !== null)) return [];
  const { measure, show, first, last } = options;
  const id = (row: Row) => `${text(row.kind)} ${text(row.code)}`;
  const columnId = (row: Row) => `${text(row.column_kind)} ${text(row.column_code)}`;
  const columns = [...new Map(rows.map((row) => [columnId(row), row]))];
  // The column with the totals comes last, also when the first row has no trade in it.
  const order = ['item', 'rest', 'total'];
  const sorted = [
    ...order.flatMap((kind) => columns.filter(([, row]) => row.column_kind === kind)),
  ];
  const cells = new Map(rows.map((row, index) => [`${id(row)}|${columnId(row)}`, index]));
  const range = first === last ? labelOf(last) : `${labelOf(first)} to ${labelOf(last)}`;
  const title = `${SIDES[options.rows]} by ${SIDES[options.columns].toLowerCase()}`;
  const flow =
    options.rows === 'flow' || options.columns === 'flow' ? '' : `${flowTitle(options.flow)}, `;
  const columnName = (row: Row) =>
    options.columns === 'product' && row.column_kind === 'item'
      ? text(row.column_code)
      : text(row.column_name);
  // In the order of the periods, not of the first row that has them.
  const ordered =
    options.columns === 'period'
      ? sorted.toSorted(([, a], [, b]) =>
          a.column_kind === 'item' && b.column_kind === 'item'
            ? text(a.column_code).localeCompare(text(b.column_code))
            : 0,
        )
      : sorted;
  return [
    {
      id: 'pivot',
      title,
      rows,
      tables: [
        {
          caption: `${title}. ${flow}${range}${SHOWN[show]}`,
          nameHeader: SIDES[options.rows],
          columns: ordered.map(([key, row]) => ({
            id: key,
            header: columnName(row),
            gap: row.column_kind === 'total',
          })),
          rows: [...new Map(rows.map((row) => [id(row), row]))].map(([key, row]) => ({
            id: key,
            name: nameOf(row, options.rows, options),
            kind: kindOf(row),
            cells: ordered.map(([column]) => {
              const index = cells.get(`${key}|${column}`) ?? -1;
              return {
                text: shown(rows[index]?.[show] ?? null, show, measure),
                from: { row: index, column: show },
              };
            }),
          })),
        },
      ],
      findings: [],
    },
  ];
}

async function concentration(ask: Ask, { options, labelOf }: Settings): Promise<ReportBlock[]> {
  const rows = await ask('concentration', parametersOf(options));
  if (!rows.length) return [];
  const { measure, flow, last } = options;
  const title = `Dependence on few countries: ${flowName(flow)}, ${labelOf(last)}`;
  const columns = [
    { id: 'amount', header: unit(measure) === 'tonnes' ? 'Tonnes' : unit(measure), main: true },
    { id: 'partners', header: 'Countries' },
    { id: 'largest', header: 'Largest', gap: true },
    { id: 'share_largest', header: 'Its share' },
    { id: 'share_three', header: 'Share of the three largest' },
    ...(rows.some((row) => number(row.share_hidden))
      ? [{ id: 'share_hidden', header: 'Hidden countries' }]
      : []),
    { id: 'index_hhi', header: 'Concentration index', gap: true },
  ];
  const quoter = new Quoter(rows, measure);
  const total = rows.find((row) => row.kind === 'total');
  if (total)
    quoter.add(
      (quote) =>
        `${quote(total, 'largest')} has ${quote(total, 'share_largest')} of all products together, and the three largest countries have ${quote(total, 'share_three')}.`,
    );
  if (total && number(total.share_hidden))
    quoter.add(
      (quote) =>
        `For ${quote(total, 'share_hidden')}, the file has no single country, for example because it is confidential. This part is not in the index, so the real dependence can be higher.`,
    );
  quoter.add(
    () =>
      'The concentration index runs from 0 to 10,000. Above 2,000, a few countries have most of the trade.',
  );
  return [
    {
      id: 'concentration',
      title,
      rows,
      tables: [
        {
          caption: title,
          nameHeader: 'Product',
          columns,
          rows: rows.map((row, index) => ({
            id: String(index),
            name: nameOf(row, 'product', options),
            kind: kindOf(row),
            cells: columns.map(({ id }) => ({
              text: shown(row[id], id, measure),
              from: { row: index, column: id },
            })),
          })),
        },
      ],
      findings: quoter.findings,
    },
  ];
}

/** The blocks of an analysis. None when there is no trade in it. */
export async function run(
  id: AnalysisId,
  options: Options,
  /** What the file has. */
  has: { flows: string[]; countries: boolean; comparable: boolean },
  labelOf: (first: string) => string,
  ask: Ask,
): Promise<ReportBlock[]> {
  const settings = { options, labelOf };
  switch (id) {
    case 'partners':
      return ranking(ask, settings, 'partner');
    case 'products':
      return ranking(ask, settings, 'product');
    case 'reporters':
      return ranking(ask, settings, 'reporter');
    case 'share':
      return shares(ask, settings);
    case 'growth':
      return growth(ask, settings, options.by);
    case 'country':
      return country(ask, settings, has.flows);
    case 'trend':
      return trend(ask, settings);
    case 'price':
      return prices(ask, settings);
    case 'balance':
      return balances(ask, settings, ['none', 'partner', 'product']);
    case 'pivot':
      return pivot(ask, settings);
    case 'concentration':
      return concentration(ask, settings);
    case 'overview': {
      const parts = await Promise.all([
        development(ask, settings),
        ...(has.countries ? [ranking(ask, settings, 'partner')] : []),
        ranking(ask, settings, 'product'),
        ...(has.comparable
          ? [growth(ask, settings, has.countries ? 'partner' : 'product', SORTS.slice(0, 2))]
          : []),
        ...(has.flows.length > 1 ? [balances(ask, settings, ['none'])] : []),
        ...(has.countries ? [concentration(ask, settings)] : []),
      ]);
      return parts.flat();
    }
  }
}
