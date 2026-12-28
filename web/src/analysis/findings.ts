/**
 * Sentences about a report. Every number in them is a cell of the report, formatted in the same way.
 * To keep it so, a number only enters a sentence through `Sentence.cell`, and a period through a header.
 */
import { formatAmount, formatChange, formatShare, withUnit, type Measure } from './format';
import { labels, monthLabel, ytdName, type PeriodColumn } from './labels';
import type { Row } from './queries';

export interface Cell {
  /** Index in the rows of the report. */
  row: number;
  column: string;
}

export interface Finding {
  text: string;
  cells: Cell[];
}

export interface Context {
  latest: string;
  measure: Measure;
  flow: 'import' | 'export';
}

const MOST = 5;

const number = (row: Row | undefined, column: string): number | null => {
  const value = row?.[column];
  return typeof value === 'number' ? value : null;
};

/** Quotes cells, and remembers which. */
class Quoter {
  readonly findings: Finding[] = [];
  private cells: Cell[] = [];
  private readonly rows: Row[];
  private readonly measure: Measure;

  constructor(rows: Row[], measure: Measure) {
    this.rows = rows;
    this.measure = measure;
  }

  cell(row: number, column: string): string {
    const value = number(this.rows[row], column);
    this.cells.push({ row, column });
    if (column.startsWith('pct_')) return formatChange(value);
    if (column.startsWith('share_')) return formatShare(value);
    return withUnit(formatAmount(value, this.measure), this.measure);
  }

  name(row: number): string {
    return String(this.rows[row]?.name);
  }

  has(row: number, ...columns: string[]): boolean {
    return columns.every((column) => number(this.rows[row], column) !== null);
  }

  add(text: string) {
    this.findings.push({ text, cells: this.cells });
    this.cells = [];
  }

  get result(): Finding[] {
    return this.findings.slice(0, MOST);
  }
}

/** Index of the row with the highest value in a column, or -1. */
function highest(rows: Row[], column: string, allowed: (row: Row) => boolean): number {
  let best = -1;
  rows.forEach((row, index) => {
    const value = number(row, column);
    if (value === null || !allowed(row)) return;
    if (best < 0 || value > (number(rows[best], column) ?? -Infinity)) best = index;
  });
  return best;
}

const flowName = (flow: Context['flow']) => `${flow}s`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Reports A, D, E and F: one block with ranked rows and a total. `role` says what the ranked rows are, for
 * example "supplier" or "EU destination".
 */
export function blockFindings(rows: Row[], context: Context, role: string): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const header: Record<PeriodColumn, string> = labels(context.latest);
  const flow = flowName(context.flow);
  const ranked = (row: Row) => row.kind === 'partner' || row.kind === 'reporter';
  const first = highest(rows, 'y', ranked);
  const total = rows.findIndex((row) => row.kind === 'total');

  if (first >= 0 && quote.has(first, 'y')) {
    const name = quote.name(first);
    quote.add(`${name} was the largest ${role} in ${header.y} with ${quote.cell(first, 'y')}.`);
    if (quote.has(first, 'share_y', 'share_ytd')) {
      const before = quote.cell(first, 'share_y');
      const now = quote.cell(first, 'share_ytd');
      quote.add(
        `The share of ${name} was ${before} in ${header.y} and ${now} in ${header.ytd_current}.`,
      );
    }
    if (quote.has(first, 'pct_ytd')) {
      const change = quote.cell(first, 'pct_ytd');
      quote.add(
        `For ${name}, ${flow} in ${header.ytd_current} changed by ${change} compared with ${header.ytd_prior}.`,
      );
    }
  }
  if (quote.has(total, 'y')) {
    const amount = quote.cell(total, 'y');
    const change = quote.has(total, 'pct_year')
      ? `, a change of ${quote.cell(total, 'pct_year')} compared with ${header.y1}`
      : '';
    quote.add(`Total ${flow} in ${header.y} were ${amount}${change}.`);
  }
  if (quote.has(total, 'ytd_current')) {
    const amount = quote.cell(total, 'ytd_current');
    const change = quote.has(total, 'pct_ytd')
      ? `, a change of ${quote.cell(total, 'pct_ytd')} compared with ${header.ytd_prior}`
      : '';
    quote.add(`Total ${flow} in ${header.ytd_current} were ${amount}${change}.`);
  }
  return quote.result;
}

/** Report B: compares January to the latest month between the last two years. */
export function trendFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const year = Number(context.latest.slice(0, 4));
  const flow = flowName(context.flow);
  const period = (value: number) => `${ytdName(context.latest)} ${String(value)}`;
  const find = (value: number, wanted: (row: Row) => boolean) =>
    rows.findIndex((r) => r.section === 'ytd' && r.period === String(value) && wanted(r));

  const compare = (subject: string, wanted: (row: Row) => boolean) => {
    const now = find(year, wanted);
    const before = find(year - 1, wanted);
    if (!quote.has(now, 'amount')) return;
    const amount = quote.cell(now, 'amount');
    const earlier = quote.has(before, 'amount')
      ? `, after ${quote.cell(before, 'amount')} in ${period(year - 1)}`
      : '';
    quote.add(`${subject} in ${period(year)} were ${amount}${earlier}.`);
  };

  compare(`Total ${flow}`, (row) => row.kind === 'total');
  const direction = context.flow === 'import' ? 'from' : 'to';
  const partners = rows.filter(
    (row) => row.section === 'ytd' && row.period === String(year) && row.kind === 'partner',
  );
  for (const partner of partners.slice(0, MOST - 1)) {
    compare(
      `${capital(flow)} ${direction} ${String(partner.name)}`,
      (row) => row.code === partner.code,
    );
  }
  return quote.result;
}

/** Report C: the latest month, the same month a year earlier, and the highest month. */
export function detailFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const flow = flowName(context.flow);
  const month = (row: number) => monthLabel(String(rows[row]?.period));
  const last = rows.length - 1;
  const say = (subject: string, row: number) => {
    quote.add(`${subject} ${month(row)} were ${quote.cell(row, context.measure)}.`);
  };
  if (quote.has(last, context.measure)) say(`${capital(flow)} in`, last);
  if (quote.has(last - 12, context.measure)) say(`One year earlier, ${flow} in`, last - 12);
  const top = highest(rows, context.measure, () => true);
  if (top >= 0) {
    quote.add(`The highest month was ${month(top)} with ${quote.cell(top, context.measure)}.`);
  }
  return quote.result;
}

/** Report G: the divisions that changed most. Amounts of different divisions are never compared. */
export function focusFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const header = labels(context.latest);
  const flow = capital(flowName(context.flow));
  const negated = rows.map((row) => ({
    pct_year: -(number(row, 'pct_year') ?? NaN),
    pct_ytd: -(number(row, 'pct_ytd') ?? NaN),
  }));
  for (const [column, now, before] of [
    ['pct_year', header.y, header.y1],
    ['pct_ytd', header.ytd_current, header.ytd_prior],
  ] as const) {
    const up = highest(rows, column, (row) => (number(row, column) ?? 0) > 0);
    const down = highest(negated, column, (row) => (number(row, column) ?? 0) > 0);
    for (const [row, word] of [
      [up, 'increase'],
      [down, 'decrease'],
    ] as const) {
      if (row < 0) continue;
      const change = quote.cell(row, column);
      quote.add(
        `${flow} of ${quote.name(row)} had the largest ${word} in ${now} compared with ${before}: ${change}.`,
      );
    }
  }
  return quote.result;
}
