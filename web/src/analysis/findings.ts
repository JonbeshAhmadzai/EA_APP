/**
 * Sentences about a report. Every number in them is a cell of the report, formatted in the same way.
 * To keep it so, a number only enters a sentence through `Quoter.cell`, and a period through a header.
 *
 * A sentence must be true for every selection. So it says which trade it is about, and it is left out when
 * partners tie, or when the amount is displayed as 0.
 */
import { formatAmount, formatChange, formatShare, withUnit, type Measure } from './format';
import { labels, monthLabel, ytdName } from './labels';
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

export type Partners = 'extra_eu' | 'intra_eu' | 'all';

export interface Context {
  latest: string;
  measure: Measure;
  flow: 'import' | 'export';
  /** Which trade the report covers: a group of partners, or the name of one partner. */
  trade: { partners: Partners } | { partner: string };
}

const MOST = 5;

const valueOf = (row: Row | undefined, column: string): number | null => {
  const value = row?.[column];
  return typeof value === 'number' ? value : null;
};

const isBeyond = (value: number, other: number, direction: 1 | -1) =>
  direction === 1 ? value > other : value < other;

class Quoter {
  private readonly findings: Finding[] = [];
  private cells: Cell[] = [];
  private readonly rows: Row[];
  private readonly measure: Measure;

  constructor(rows: Row[], measure: Measure) {
    this.rows = rows;
    this.measure = measure;
  }

  /** The cell as the report displays it, without a unit. */
  private shown(row: number, column: string): string {
    const value = valueOf(this.rows[row], column);
    if (column.startsWith('pct_')) return formatChange(value);
    if (column.startsWith('share_')) return formatShare(value);
    return formatAmount(value, this.measure);
  }

  /** Quotes a cell, and remembers it for the sentence. */
  cell(row: number, column: string): string {
    this.cells.push({ row, column });
    const text = this.shown(row, column);
    return column.startsWith('pct_') || column.startsWith('share_')
      ? text
      : withUnit(text, this.measure);
  }

  name(row: number): string {
    return String(this.rows[row]?.name);
  }

  has(row: number, column: string): boolean {
    return valueOf(this.rows[row], column) !== null;
  }

  /** Whether there is an amount that is not displayed as 0. */
  hasAmount(row: number, column: string): boolean {
    return this.has(row, column) && this.shown(row, column) !== '0';
  }

  /** The row with the highest or lowest value, or -1 if there is none, or if two look the same. */
  extreme(column: string, direction: 1 | -1, allowed: (row: Row) => boolean = () => true): number {
    let best = -1;
    let tied = false;
    for (const [index, row] of this.rows.entries()) {
      const value = valueOf(row, column);
      if (value === null || !allowed(row)) continue;
      if (best >= 0 && this.shown(index, column) === this.shown(best, column)) tied = true;
      else if (best < 0 || isBeyond(value, valueOf(this.rows[best], column) ?? 0, direction)) {
        best = index;
        tied = false;
      }
    }
    return tied ? -1 : best;
  }

  add(text: string) {
    this.findings.push({ text: text.charAt(0).toUpperCase() + text.slice(1), cells: this.cells });
    this.cells = [];
  }

  get result(): Finding[] {
    return this.findings.slice(0, MOST);
  }
}

/** "imports from China", or "exports to countries outside the EU". */
function tradeWith(flow: Context['flow'], trade: Context['trade']): string {
  const direction = flow === 'import' ? 'from' : 'to';
  if ('partner' in trade) return `${flow}s ${direction} ${trade.partner}`;
  if (trade.partners === 'all') return `${flow}s`;
  return trade.partners === 'extra_eu'
    ? `${flow}s ${direction} countries outside the EU`
    : `${flow}s ${direction} EU countries`;
}

/**
 * What the largest row of a block is. With one partner, the rows are member states. Otherwise a partner that
 * Eurostat doesn't name can be larger, and is part of the rest row.
 */
function roleOf({ flow, trade }: Context): string {
  if ('partner' in trade) return flow === 'import' ? 'EU destination' : 'EU origin';
  const role = flow === 'import' ? 'named supplier' : 'named destination';
  if (trade.partners === 'all') return role;
  return `${role} ${trade.partners === 'extra_eu' ? 'outside' : 'in'} the EU`;
}

/** Reports A, D and E, and the first two blocks of F: ranked rows, and one total. */
export function blockFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const header = labels(context.latest);
  const { flow, trade } = context;
  const all = tradeWith(flow, trade);

  const first = quote.extreme('y', 1, (row) => row.kind === 'partner' || row.kind === 'reporter');
  if (quote.hasAmount(first, 'y')) {
    const name = quote.name(first);
    quote.add(
      `${name} was the largest ${roleOf(context)} in ${header.y} with ${quote.cell(first, 'y')}.`,
    );
    if (quote.has(first, 'share_y') && quote.has(first, 'share_ytd')) {
      const before = quote.cell(first, 'share_y');
      const now = quote.cell(first, 'share_ytd');
      quote.add(
        `The share of ${name} was ${before} in ${header.y} and ${now} in ${header.ytd_current}.`,
      );
    }
    if (quote.has(first, 'pct_ytd')) {
      const subject =
        'partner' in trade
          ? `${flow}s by ${name} ${flow === 'import' ? 'from' : 'to'} ${trade.partner}`
          : tradeWith(flow, { partner: name });
      const change = quote.cell(first, 'pct_ytd');
      quote.add(
        `${subject} in ${header.ytd_current} changed by ${change} compared with ${header.ytd_prior}.`,
      );
    }
  }

  const totals = rows.flatMap((row, index) => (row.kind === 'total' ? [index] : []));
  const [total] = totals;
  if (total !== undefined && totals.length === 1) {
    addTotal(quote, total, `total ${all}`, header, 'year');
    addTotal(quote, total, `total ${all}`, header, 'ytd');
  }
  return quote.result;
}

function addTotal(
  quote: Quoter,
  row: number,
  subject: string,
  header: ReturnType<typeof labels>,
  period: 'year' | 'ytd',
) {
  const [amount, change, now, before] =
    period === 'year'
      ? (['y', 'pct_year', header.y, header.y1] as const)
      : (['ytd_current', 'pct_ytd', header.ytd_current, header.ytd_prior] as const);
  if (!quote.hasAmount(row, amount)) return;
  const text = `${subject} in ${now} were ${quote.cell(row, amount)}`;
  quote.add(
    quote.has(row, change)
      ? `${text}, a change of ${quote.cell(row, change)} compared with ${before}.`
      : `${text}.`,
  );
}

/** Report F, third block: Extra-EU, Intra-EU and both together. */
export function totalsFindings(rows: Row[], context: Omit<Context, 'trade'>): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const header = labels(context.latest);
  const subject = (row: Row) =>
    row.code === 'all'
      ? `total ${context.flow}s, inside and outside the EU,`
      : tradeWith(context.flow, { partners: row.code as Partners });
  rows.forEach((row, index) => {
    addTotal(quote, index, subject(row), header, 'year');
  });
  rows.forEach((row, index) => {
    if (row.code === 'all') addTotal(quote, index, subject(row), header, 'ytd');
  });
  return quote.result;
}

/** Report B: January to the latest month, this year and last year. */
export function trendFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const year = Number(context.latest.slice(0, 4));
  const period = (value: number) => `${ytdName(context.latest)} ${String(value)}`;
  const find = (value: number, kind: Row['kind'], code: Row['code']) =>
    rows.findIndex(
      (row) =>
        row.section === 'ytd' &&
        row.period === String(value) &&
        row.kind === kind &&
        row.code === code,
    );

  const compare = (subject: string, kind: Row['kind'], code: Row['code']) => {
    const now = find(year, kind, code);
    const before = find(year - 1, kind, code);
    if (!quote.hasAmount(now, 'amount')) return;
    const text = `${subject} in ${period(year)} were ${quote.cell(now, 'amount')}`;
    quote.add(
      quote.hasAmount(before, 'amount')
        ? `${text}, after ${quote.cell(before, 'amount')} in ${period(year - 1)}.`
        : `${text}.`,
    );
  };

  compare(`total ${tradeWith(context.flow, context.trade)}`, 'total', null);
  for (const row of rows) {
    if (row.section === 'ytd' && row.period === String(year) && row.kind === 'partner') {
      compare(tradeWith(context.flow, { partner: String(row.name) }), 'partner', row.code ?? null);
    }
  }
  return quote.result;
}

/** Report C: the latest month, the same month a year earlier, and the highest month. */
export function detailFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const column = context.measure;
  const trade = tradeWith(context.flow, context.trade);
  const month = (row: number) => monthLabel(String(rows[row]?.period));
  const last = rows.length - 1;
  if (last < 0) return [];

  if (!quote.has(last, column)) {
    quote.cell(last, column);
    quote.add(`no ${trade} were recorded in ${month(last)}.`);
  } else if (quote.hasAmount(last, column)) {
    quote.add(`${trade} in ${month(last)} were ${quote.cell(last, column)}.`);
  }
  if (quote.hasAmount(last - 12, column)) {
    quote.add(
      `${trade} in ${month(last - 12)}, one year earlier, were ${quote.cell(last - 12, column)}.`,
    );
  }
  const top = quote.extreme(column, 1);
  if (quote.hasAmount(top, column)) {
    quote.add(
      `The highest month since ${month(0)} was ${month(top)} with ${quote.cell(top, column)}.`,
    );
  }
  return quote.result;
}

/**
 * Report G: the highest and lowest percentage changes, and trade that stopped. Amounts of different
 * divisions are never compared: a tonne of bauxite is not a tonne of foil.
 */
export function focusFindings(rows: Row[], context: Context): Finding[] {
  const quote = new Quoter(rows, context.measure);
  const header = labels(context.latest);
  const direction = context.flow === 'import' ? 'from' : 'to';
  const partner = 'partner' in context.trade ? ` ${direction} ${context.trade.partner}` : '';
  const trade = (row: number) => `${context.flow}s of ${quote.name(row)}${partner}`;
  const periods = [
    ['pct_year', 'y', 'y1'],
    ['pct_ytd', 'ytd_current', 'ytd_prior'],
  ] as const;

  for (const [change, now, before] of periods) {
    // With one change there is nothing to compare.
    if (rows.filter((_, row) => quote.has(row, change)).length < 2) continue;
    for (const [direction, word] of [
      [1, 'highest'],
      [-1, 'lowest'],
    ] as const) {
      const row = quote.extreme(change, direction);
      if (row < 0) continue;
      const value = quote.cell(row, change);
      quote.add(
        `Of the percentage changes shown for ${header[now]} compared with ${header[before]}, the ${word} is ${value}, for ${trade(row)}.`,
      );
    }
  }
  // No percentage is shown for these, so the sentences above don't cover them.
  for (const [, now, before] of periods.toReversed()) {
    rows.forEach((_, row) => {
      if (quote.has(row, now) || !quote.hasAmount(row, before)) return;
      quote.cell(row, now); // the dash
      const amount = quote.cell(row, before);
      quote.add(
        `No ${trade(row)} were recorded in ${header[now]}, after ${amount} in ${header[before]}.`,
      );
    });
  }
  return quote.result;
}
