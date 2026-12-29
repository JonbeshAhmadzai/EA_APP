/** Runs the queries behind a report. */
import type { Row, Value, ViewName } from '../analysis/queries';
import { monthLabel } from '../analysis/labels';
import {
  areaOf,
  codesAfter,
  dateLabel,
  detailedCodes,
  FIRST,
  LATEST,
  manifest,
  prefixesOf,
} from '../data/codes';
import { answer, type Need } from '../data/engine';
import type { Pull } from '../data/workspace';
import { byLevel, type Query } from './query';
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
  /** Empty for a chapter, which has several. */
  hs4: string | null;
  division: string | null;
  flow: string;
  value_eur: number | null;
  qty_tonnes: number | null;
  flags: string | null;
}

export function explorerStep(query: Query): Step {
  const { products, partners, reporter, flow, from, to, rows, pull } = byLevel(query);
  return {
    id: 'rows',
    view: rows === 'detail' ? 'trade_rows' : 'trade_totals',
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

type Asked = Pick<Query, 'products' | 'partners' | 'reporter' | 'flow'>;

const sameSide = (pull: Pull, { reporter, flow }: Asked) =>
  pull.reporter === reporter && pull.flow === FLOWS[flow];
/** No partners means all of them. A trade area needs all of them too. */
const hasPartner = (pull: Pull, partner: string) =>
  !pull.partners.length || pull.partners.includes(partner);
/** Eurostat may not have published the newest months yet. Without any figures, a pull doesn't have them. */
const hasMonth = (pull: Pull, month: string) =>
  pull.first <= month && month <= pull.last && (month <= LATEST || month <= pull.newest);
const outsideOf = ({ from, to }: Query) =>
  monthsOf(from, to).filter((month) => month < FIRST || month > LATEST);

function lacking(
  query: Asked,
  months: string[],
  pulls: Pull[],
  has: (pull: Pull, month: string) => boolean,
): string[] {
  if (!months.length) return [];
  const codes = detailedCodes(query.products);
  const useful = pulls
    .filter((pull) => sameSide(pull, query))
    .map((pull) => {
      // It asked for a heading before Eurostat added this code to it, so it has nothing less without the code.
      const added = codesAfter(pull.extracted.slice(0, 7));
      const asked = detailedCodes(pull.query.products).filter((code) => added.has(code));
      return { pull, codes: new Set([...pull.products, ...asked]) };
    });
  const partners = query.partners.length ? query.partners : [''];
  return months.filter((month) => {
    const now = useful.filter(({ pull }) => has(pull, month));
    return !codes.every((code) =>
      partners.every((partner) =>
        now.some(({ pull, codes: has }) => has.has(code) && hasPartner(pull, partner)),
      ),
    );
  });
}

/**
 * The months of a query that neither the shared base nor a pull has completely. Without this check, a total
 * over such months would look right but be too low.
 */
export const missingMonths = (query: Query, pulls: Pull[]) =>
  lacking(byLevel(query), outsideOf(query), pulls, hasMonth);

/** Whether a pull was extracted for all of a query. */
export const covers = (pull: Pull, query: Query) =>
  !lacking(
    byLevel(query),
    monthsOf(query.from, query.to),
    [pull],
    ({ first, last }, month) => first <= month && month <= last,
  ).length;

/** The pulls that give figures to a query. For each month, code and partner, that is the newest that has it. */
export function pullsFor(query: Query, pulls: Pull[]): Pull[] {
  if (query.pull !== undefined) return pulls.filter(({ id }) => id === query.pull);
  const codes = detailedCodes(byLevel(query).products);
  const { partners } = query;
  const asked = (partner: string) =>
    !partners.length || partners.includes(partner) || partners.includes(areaOf(partner));
  const useful = pulls
    .filter((pull) => sameSide(pull, query) && (!pull.partners.length || pull.partners.some(asked)))
    .toSorted((a, b) => (a.id < b.id ? 1 : -1));
  const used = new Set<Pull>();
  for (const month of outsideOf(query)) {
    const now = useful.filter((pull) => hasMonth(pull, month));
    for (const code of codes) {
      const covered = new Set<string>();
      for (const pull of now) {
        if (!pull.products.includes(code)) continue;
        const added = pull.partners.filter((one) => asked(one) && !covered.has(one));
        // Newer ones replace all of it.
        if (pull.partners.length && !added.length) continue;
        used.add(pull);
        for (const one of added) covered.add(one);
        // Older ones have nothing to add.
        if (!pull.partners.length || (partners.length && partners.every((one) => covered.has(one))))
          break;
      }
    }
  }
  return pulls.filter((pull) => used.has(pull));
}

/** What to know about months that are newer than the shared base. */
export function incomplete({ to }: Query, used: Pull[]): string | undefined {
  if (to <= LATEST) return undefined;
  const newest =
    used
      .map((pull) => pull.newest)
      .toSorted()
      .at(-1) ?? '';
  const from = newest > LATEST ? newest : LATEST;
  return (
    `Months after ${monthLabel(LATEST)} are not complete. EU countries report their trade with each other later, so totals that include it are too low.` +
    (from < to ? ` Eurostat had no figures yet after ${monthLabel(from)}.` : '')
  );
}

/** The dates of pulls, for a badge or a sentence. */
export const extractedText = (pulls: Pull[]) =>
  [...new Set(pulls.map(({ extracted }) => dateLabel(extracted)))].join(', ');
