/** Runs the queries behind a report. */
import type { Row, Value, ViewName } from '../analysis/queries';
import { detailedCodes, FIRST, LATEST, manifest, prefixesOf } from '../data/codes';
import { answer, type Need } from '../data/engine';
import type { Pull } from '../data/workspace';
import type { Query } from './query';
import { SUMMARY_BLOCKS, TOP_N, WATCH_LIST, type Choice, type ReportDefinition } from './reports';

export const FLOWS = { import: '1', export: '2' };
const DAY = `${LATEST}-01`;
const YEAR = Number(LATEST.slice(0, 4));

/** One query of a report: the file in sql/views, its parameters, and the figures that it needs. */
export interface Step {
  /** The block of the report. */
  id: string;
  view: ViewName;
  parameters: Record<string, Value>;
  need: Need;
}

export function stepsOf({ letter }: ReportDefinition, choice: Choice): Step[] {
  const { reporter, measure, partner } = choice;
  const common = { latest: DAY, flow: FLOWS[choice.flow], measure };
  const step = (
    id: string,
    view: ViewName,
    codes: string[],
    parameters: Record<string, Value>,
    first = `${String(YEAR - 3)}-01`,
  ): Step => ({
    id,
    view,
    parameters: { ...common, ...parameters },
    need: { codes, first, last: LATEST },
  });
  const summary = (id: string, codes: string[], partners: string) =>
    step(id, 'partner_summary', codes, { reporter, partners, codes: codes.join(), top_n: TOP_N });

  const codes = prefixesOf(choice.product);
  switch (letter) {
    case 'A':
      return (choice.group === 'all' ? SUMMARY_BLOCKS : [choice.group]).map((id) =>
        summary(id, prefixesOf(id), choice.partners),
      );
    case 'B':
      return [
        step(
          'trend',
          'monthly_trend',
          codes,
          {
            reporter,
            partners: choice.partners,
            codes: codes.join(),
            first_year: Number(choice.from),
            top_n: Number(choice.top),
          },
          // The largest partners are those of the last full year.
          `${choice.from}-01`,
        ),
      ];
    case 'C':
      return [
        step(
          'detail',
          'partner_product_detail',
          codes,
          { reporter, partner, codes: codes.join(), first_year: Number(choice.from) },
          // The average of January needs the 11 months before it.
          `${String(Number(choice.from) - 1)}-02`,
        ),
      ];
    case 'D':
      return [
        step(
          'shares',
          'cn8_breakdown',
          [choice.heading],
          {
            reporter,
            partners: choice.partners,
            hs4: choice.heading,
            watch: WATCH_LIST.join(),
            top_n: TOP_N,
          },
          `${String(YEAR - 1)}-01`,
        ),
      ];
    case 'E':
      return [
        step('destinations', 'supplier_destinations', codes, {
          partner,
          codes: codes.join(),
          top_n: TOP_N,
        }),
      ];
    case 'F':
      return [
        summary('extra_eu', codes, 'extra_eu'),
        summary('intra_eu', codes, 'intra_eu'),
        step('totals', 'extra_intra_totals', codes, { reporter, codes: codes.join() }),
      ];
    case 'G':
      return [step('focus', 'country_focus', ['26', '28', '76', '87'], { reporter, partner })];
  }
}

export const run = ({ view, parameters, need }: Step) => answer(manifest, view, parameters, need);

export interface ExplorerRow {
  period: string;
  reporter: string;
  partner: string;
  partner_name: string;
  product: string;
  hs4: string;
  division: string;
  flow: string;
  value_eur: number | null;
  qty_tonnes: number | null;
  flags: string | null;
}

export function explorerStep(query: Query): Step {
  const { products, partners, reporter, flow, from, to, rows, pull } = query;
  return {
    id: 'rows',
    view: rows === 'chosen' ? 'trade_totals' : 'trade_rows',
    parameters: {
      codes: products.join(),
      partners: partners.join() || 'all',
      reporter,
      flow: FLOWS[flow],
      first: `${from}-01`,
      last: `${to}-01`,
    },
    need: { codes: products, first: from, last: to, ...(pull !== undefined && { pull }) },
  };
}
/** The most rows that the app shows, or writes in one sheet. */
export const MOST_ROWS = 100_000;
export async function countRows(query: Query): Promise<number> {
  const { view, parameters, need } = explorerStep(query);
  const [row] = await answer(manifest, view, parameters, need, true);
  return Number(row?.n);
}
export const loadRows = async (query: Query) =>
  (await run(explorerStep(query))) as unknown as (ExplorerRow & Row)[];

const next = (month: string) => {
  const [year = 0, number = 0] = month.split('-').map(Number);
  return number === 12
    ? `${String(year + 1)}-01`
    : `${String(year)}-${String(number + 1).padStart(2, '0')}`;
};
export function monthsOf(first: string, last: string): string[] {
  const months = [];
  for (let month = first; month <= last; month = next(month)) months.push(month);
  return months;
}

/**
 * The months of a query that neither the shared base nor a pull has completely. Without this check, a total
 * over such months would look right but be too low.
 */
export function missingMonths(
  query: Pick<Query, 'products' | 'partners' | 'reporter' | 'flow' | 'from' | 'to'>,
  pulls: Pull[],
): string[] {
  const outside = monthsOf(query.from, query.to).filter((month) => month < FIRST || month > LATEST);
  if (!outside.length) return [];
  const codes = detailedCodes(query.products);
  const useful = pulls.filter(
    ({ reporter, flow }) => reporter === query.reporter && flow === FLOWS[query.flow],
  );
  // No partners means all of them. A trade area needs all of them too.
  const partners = query.partners.length ? query.partners : [''];
  return outside.filter((month) => {
    const now = useful.filter(({ first, last }) => first <= month && month <= last);
    return !codes.every((code) =>
      partners.every((partner) =>
        now.some(
          (pull) =>
            pull.products.includes(code) &&
            (!pull.partners.length || pull.partners.includes(partner)),
        ),
      ),
    );
  });
}

/** The pulls that a query with months outside the shared base uses. */
export const pullsFor = (query: Query, pulls: Pull[]) =>
  pulls.filter(
    ({ id, reporter, flow, first, last }) =>
      id === query.pull ||
      (query.pull === undefined &&
        reporter === query.reporter &&
        flow === FLOWS[query.flow] &&
        ((query.from < FIRST && first < FIRST && first <= query.to && last >= query.from) ||
          (query.to > LATEST && last > LATEST && first <= query.to && last >= query.from))),
  );
