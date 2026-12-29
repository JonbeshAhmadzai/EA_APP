import { monthLabel } from '../analysis/labels';
import {
  areaOf,
  countries,
  countryName,
  detailedCodes,
  divisions,
  FIRST,
  LATEST,
  prefixesOf,
  products,
  reporterName,
  reporterOptions,
} from '../data/codes';
import { SUMMARY_BLOCKS, type Choice, type ReportDefinition } from './reports';

/**
 * A row for every code of a level, or one for each chosen product. 'detail' is CN8: addresses that people saved have it.
 */
export type Rows = 'detail' | 'HS6' | 'HS4' | 'HS2' | 'chosen';
export const ROWS: { value: Rows; label: string }[] = [
  { value: 'HS2', label: 'HS2' },
  { value: 'HS4', label: 'HS4' },
  { value: 'HS6', label: 'HS6' },
  { value: 'detail', label: 'CN8' },
  { value: 'chosen', label: 'Chosen' },
];

/** A query of Data explorer. */
export interface Query {
  products: string[];
  /** Countries and trade areas. None means all of them. */
  partners: string[];
  /** One reporter, or 'members' for each member state. */
  reporter: string;
  flow: 'import' | 'export';
  from: string;
  to: string;
  rows: Rows;
  /** Shows the figures of one pull instead of the shared base. */
  pull?: number;
}

/** The query in the address. Lists are separated by commas. */
export type QuerySearch = Partial<Record<keyof Query, string>>;

export const AREAS: Record<string, string> = {
  extra_eu: 'All countries outside the EU',
  intra_eu: 'All EU countries',
};
export const MEMBERS = 'members';
export const queryReporters = [...reporterOptions, { value: MEMBERS, label: 'Each member state' }];

const YEAR = Number(LATEST.slice(0, 4));
export const START: Query = {
  products: ['76061193', '76061292'],
  partners: ['CN', 'TR', 'CH', 'NO'],
  reporter: 'EU27_2020',
  flow: 'import',
  from: `${String(YEAR - 2)}-01`,
  to: LATEST,
  rows: 'detail',
};

const KEYS = ['products', 'partners', 'reporter', 'flow', 'from', 'to', 'rows', 'pull'] as const;

export function readSearch(search: Record<string, unknown>): QuerySearch {
  return Object.fromEntries(
    KEYS.flatMap((key) => {
      const value = search[key];
      return typeof value === 'string' || typeof value === 'number' ? [[key, String(value)]] : [];
    }),
  );
}

const CODES = new Set(products.map(({ code }) => code));
const PARTNERS = new Set([...countries.map(({ code }) => code), ...Object.keys(AREAS)]);

const DIGITS = { HS2: 2, HS4: 4, HS6: 6 };
/**
 * The query with the codes that its rows have. A row for 7606 has all of 7606, also when only one of its products was
 * chosen: with less, the row would look like the whole heading.
 */
export function byLevel<T extends Pick<Query, 'products' | 'rows'>>(query: T): T {
  const { rows, products: chosen } = query;
  if (rows === 'detail' || rows === 'chosen') return query;
  const codes = detailedCodes(chosen).map((code) => code.slice(0, DIGITS[rows]));
  return { ...query, products: [...new Set(codes)].toSorted() };
}

/** What is missing in the address has its default. Unknown codes are left out. */
export function toQuery(search: QuerySearch): Query {
  const list = (value: string | undefined, known: Set<string>, missing: string[]) =>
    value === undefined
      ? missing
      : [...new Set(value.split(','))].filter((code) => known.has(code));
  const pull = Number(search.pull);
  const partners = list(search.partners, PARTNERS, START.partners);
  return {
    products: list(search.products, CODES, START.products),
    // Only an empty list means all partners. One with nothing but unknown codes doesn't.
    partners: search.partners && !partners.length ? START.partners : partners,
    reporter:
      queryReporters.find(({ value }) => value === search.reporter)?.value ?? START.reporter,
    flow: search.flow === 'export' ? 'export' : 'import',
    from: search.from ?? START.from,
    to: search.to ?? START.to,
    rows: ROWS.find(({ value }) => value === search.rows)?.value ?? 'detail',
    ...(Number.isInteger(pull) && pull > 0 && { pull }),
  };
}
/** The query of a pull, as it was saved. */
export const readQuery = (saved: Record<string, unknown>) => toQuery(readSearch(saved));

export const toSearch = ({ pull, products, partners, ...rest }: Query): QuerySearch => ({
  ...rest,
  products: products.join(),
  partners: partners.join(),
  ...(pull !== undefined && { pull: String(pull) }),
});

/** Whether two queries ask for the same figures. */
export const sameQuery = (a: Query, b: Query) => {
  const key = ({ products, partners, ...rest }: Query) =>
    JSON.stringify(
      Object.entries(
        toSearch({
          ...rest,
          pull: undefined,
          products: products.toSorted(),
          partners: partners.toSorted(),
        }),
      ).toSorted(),
    );
  return key(a) === key(b);
};

const isMonth = (value: string) => /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value);
export const isValid = ({ products, from, to }: Query) =>
  products.length > 0 && isMonth(from) && isMonth(to) && from <= to;
/** Whether the shared base lacks some of the months. */
export const isOutside = ({ from, to }: Query) => from < FIRST || to > LATEST;

const some = (names: string[], what: string) =>
  names.length > 4 ? `${String(names.length)} ${what}` : names.join(', ');
const AREA_TEXT: Record<string, string> = {
  extra_eu: 'countries outside the EU',
  intra_eu: 'EU countries',
};
export const partnerText = (code: string) => AREA_TEXT[code] ?? countryName(code);

/** One line that says what figures answer. */
export function describe({ products, partners, reporter, flow, from, to, rows }: Query): string {
  const who = reporter === MEMBERS ? 'Each member state: ' : `${reporterName(reporter)} `;
  const direction = flow === 'import' ? 'imports from' : 'exports to';
  const others = partners.length ? some(partners.map(partnerText), 'partners') : 'all partners';
  const months = isMonth(from) && isMonth(to) ? `${monthLabel(from)} to ${monthLabel(to)}` : '';
  const kind = rows === 'chosen' ? ' (added up)' : rows === 'detail' ? '' : ` (by ${rows})`;
  return `${who}${direction} ${others}: ${some(products, 'products')}${kind}, ${months}`;
}

/** The query behind a report. */
export function queryOf({ letter, inputs }: ReportDefinition, choice: Choice): Query {
  const groups =
    letter === 'G'
      ? divisions.map(({ id }) => id)
      : choice.group === 'all'
        ? SUMMARY_BLOCKS
        : [choice.group];
  const chosen = inputs.includes('heading')
    ? [choice.heading]
    : (inputs.includes('product') ? [choice.product] : groups).flatMap(prefixesOf);
  // "76XX" is a group of codes, not a code.
  const products = chosen.flatMap((code) => (CODES.has(code) ? [code] : detailedCodes([code])));
  return {
    products,
    partners: inputs.includes('partner')
      ? [choice.partner]
      : inputs.includes('partners') && choice.partners !== 'all'
        ? [choice.partners]
        : [],
    reporter: letter === 'E' ? MEMBERS : choice.reporter,
    flow: choice.flow,
    from: `${inputs.includes('from') ? choice.from : String(YEAR - 3)}-01`,
    to: LATEST,
    rows: 'detail',
  };
}

/**
 * The settings of report D for a query, if all products share one heading. `wider` says what the report shows
 * beyond the query.
 */
export function breakdownOf(
  query: Query,
): { choice: Partial<Choice>; wider: string[] } | undefined {
  const headings = new Set(query.products.map((product) => product.slice(0, 4)));
  const [heading] = headings;
  if (
    headings.size !== 1 ||
    heading?.length !== 4 ||
    query.reporter === MEMBERS ||
    !CODES.has(heading)
  )
    return undefined;
  const areas = new Set(query.partners.map(areaOf));
  const [area] = areas;
  const partners = areas.size === 1 && (area === 'extra_eu' || area === 'intra_eu') ? area : 'all';
  const asked = new Set(detailedCodes(query.products));
  const { reporter, flow } = query;
  return {
    choice: { heading, reporter, flow, partners },
    wider: [
      ...(detailedCodes([heading]).some((code) => !asked.has(code))
        ? [`every product of ${heading}`]
        : []),
      ...(query.partners.length && !query.partners.includes(partners)
        ? [`the largest of ${partners === 'all' ? 'all partners' : partnerText(partners)}`]
        : []),
      ...(query.from === `${String(YEAR - 1)}-01` && query.to === LATEST
        ? []
        : [`${String(YEAR - 1)} and ${String(YEAR)} up to ${monthLabel(LATEST)}`]),
    ],
  };
}
