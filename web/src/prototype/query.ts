import { monthLabel } from '../analysis/labels';
import { codesOf, LATEST, partnerName } from './data';
import type { Choice, ReportDefinition } from './reports';

/** A query of Data explorer. No partners means all of them. */
export interface Query {
  products: string[];
  partners: string[];
  reporter: string;
  flow: 'import' | 'export';
  from: string;
  to: string;
}

/** The query in the address. Lists are separated by commas. */
export type QuerySearch = Partial<Record<keyof Query, string>>;

/** The only query that the prototype has figures for. */
export const EXAMPLE: Query = {
  products: ['76061193', '76061292'],
  partners: ['CN', 'TR', 'CH', 'NO'],
  reporter: 'EU27_2020',
  flow: 'import',
  from: '2024-01',
  to: LATEST,
};

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;

export function readSearch(search: Record<string, unknown>): QuerySearch {
  const keys = ['products', 'partners', 'reporter', 'flow', 'from', 'to'] as const;
  return Object.fromEntries(
    keys.flatMap((key) => {
      const value = text(search[key]);
      return value === undefined ? [] : [[key, value]];
    }),
  );
}

export function toQuery(search: QuerySearch): Query {
  const list = (value: string | undefined, missing: string[]) =>
    value === undefined ? missing : value.split(',').filter(Boolean);
  return {
    products: list(search.products, EXAMPLE.products),
    partners: list(search.partners, EXAMPLE.partners),
    reporter: search.reporter ?? EXAMPLE.reporter,
    flow: search.flow === 'export' ? 'export' : 'import',
    from: search.from ?? EXAMPLE.from,
    to: search.to ?? EXAMPLE.to,
  };
}

export const toSearch = (query: Query): QuerySearch => ({
  ...query,
  products: query.products.join(','),
  partners: query.partners.join(','),
});

export const sameQuery = (a: Query, b: Query) => {
  const key = (query: Query) =>
    JSON.stringify(
      toSearch({
        ...query,
        products: query.products.toSorted(),
        partners: query.partners.toSorted(),
      }),
    );
  return key(a) === key(b);
};

const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export const isValid = ({ products, from, to }: Query) =>
  products.length > 0 && isMonth(from) && isMonth(to) && from <= to;

const some = (names: string[], what: string) =>
  names.length > 4 ? `${String(names.length)} ${what}` : names.join(', ');

/** One line that says what figures answer. */
export function describe({ products, partners, reporter, flow, from, to }: Query): string {
  const who = reporter === 'EU27_2020' ? 'EU27' : partnerName(reporter);
  const direction = flow === 'import' ? 'imports from' : 'exports to';
  const others = partners.length ? some(partners.map(partnerName), 'partners') : 'all partners';
  const months = isMonth(from) && isMonth(to) ? `${monthLabel(from)} to ${monthLabel(to)}` : '';
  return `${who} ${direction} ${others}: ${some(products, 'products')}, ${months}`;
}

/** The query behind a report. Reports with a fixed first year start there. */
export function queryOf(
  { letter, inputs }: ReportDefinition,
  choice: Choice,
  blocks: string[],
): Query {
  const divisionCodes = (id: string) => codesOf(id).split(' + ').filter(Boolean);
  const byProduct = divisionCodes(choice.product);
  const products = inputs.includes('heading')
    ? [choice.heading]
    : inputs.includes('product')
      ? byProduct.length
        ? byProduct
        : [choice.product]
      : blocks.flatMap(divisionCodes);
  const year = Number(LATEST.slice(0, 4));
  return {
    products,
    partners: inputs.includes('partner') ? [choice.partner] : [],
    // Report E is about all member states, so their total is the closest.
    reporter: letter === 'E' ? 'EU27_2020' : choice.reporter,
    flow: choice.flow,
    from: letter === 'B' || letter === 'C' ? '2022-01' : `${String(year - 3)}-01`,
    to: LATEST,
  };
}

/** The settings of report D for a query, if all products share one heading. */
export function breakdownOf({ products, reporter, flow }: Query): Partial<Choice> | undefined {
  const headings = new Set(products.map((product) => product.slice(0, 4)));
  const [heading] = headings;
  return headings.size === 1 && heading ? { heading, reporter, flow } : undefined;
}
