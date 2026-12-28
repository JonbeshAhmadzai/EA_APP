/** The seven reports of config/views.yaml, and the settings that a person can choose. */
import views from '../../../config/views.yaml';
import { countries, divisions, LATEST, products, reporterOptions } from '../data/codes';

export type Letter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

interface ViewsFile {
  defaults: {
    reporter: string;
    partners: 'extra_eu' | 'intra_eu' | 'all';
    flow: 'import' | 'export';
    measure: 'qty_tonnes' | 'value_eur';
    top_n: number;
  };
  watch_list: string[];
  mirror_partners: string[];
  reports: Record<
    Letter,
    {
      id: string;
      title: string;
      blocks?: string[];
      first_year?: number;
      top_n?: { default: number; min: number; max: number };
    }
  >;
}
const { defaults, watch_list, mirror_partners, reports: definitions } = views as ViewsFile;

export const WATCH_LIST = watch_list;
/** Partners that people may expect as reporters. */
export const MIRROR = mirror_partners;
export const TOP_N = defaults.top_n;
/** The divisions of report A, in the order of its blocks. */
export const SUMMARY_BLOCKS = definitions.A.blocks ?? [];

type Input = 'group' | 'partners' | 'product' | 'partner' | 'heading' | 'top' | 'from';
const SCREEN: Record<Letter, { question: string; inputs: Input[] }> = {
  A: {
    question: 'Who are the main partners for each product group?',
    inputs: ['group', 'partners'],
  },
  B: {
    question: 'How did trade with the main partners develop from month to month?',
    inputs: ['product', 'partners', 'top', 'from'],
  },
  C: {
    question: 'How does trade in one product with one partner develop?',
    inputs: ['partner', 'product', 'from'],
  },
  D: {
    question: 'Who are the main partners for each detailed product, and what is their share?',
    inputs: ['heading', 'partners'],
  },
  E: {
    question: 'Which member states trade most with one partner?',
    inputs: ['partner', 'product'],
  },
  F: {
    question: 'How much trade is with the rest of the world, and how much inside the EU?',
    inputs: ['product'],
  },
  G: { question: 'What does the EU trade with one partner?', inputs: ['partner'] },
};

export interface ReportDefinition {
  letter: Letter;
  /** In the address, and in config/views.yaml. */
  id: string;
  title: string;
  question: string;
  inputs: Input[];
}
export const reports: ReportDefinition[] = (Object.keys(SCREEN) as Letter[]).map((letter) => ({
  letter,
  id: definitions[letter].id,
  title: definitions[letter].title,
  ...SCREEN[letter],
}));

export interface Choice {
  reporter: string;
  flow: 'import' | 'export';
  partners: 'extra_eu' | 'intra_eu' | 'all';
  measure: 'qty_tonnes' | 'value_eur';
  /** Report A: one division, or all of them. */
  group: string;
  product: string;
  partner: string;
  heading: string;
  /** How many partners report B shows. */
  top: string;
  /** The first year of reports B and C. */
  from: string;
}

const range = (first: number, last: number) =>
  // eslint-disable-next-line app/no-figures -- a list of years
  Array.from({ length: last - first + 1 }, (_, index) => String(first + index));
const { min = 3, max = 10, default: top = 5 } = definitions.B.top_n ?? {};
export const TOP = range(min, max);
const LAST_YEAR = Number(LATEST.slice(0, 4)) - 1;
/** Newest first. Years before the shared base need figures that the person extracted. */
export const FIRST_YEARS = range(2002, LAST_YEAR).toReversed();

export function defaultsOf(letter: Letter): Choice {
  return {
    reporter: defaults.reporter,
    flow: defaults.flow,
    partners: defaults.partners,
    measure: defaults.measure,
    group: 'all',
    product: letter === 'C' ? '76042910' : 'extrusions',
    partner: letter === 'E' ? 'TR' : letter === 'G' ? 'NO' : 'CN',
    heading: '7606',
    top: String(top),
    from: String(definitions[letter].first_year ?? definitions.B.first_year ?? LAST_YEAR),
  };
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((one) => one === String(value));

const HEADINGS = products.filter(({ level }) => level === 'HS4').map(({ code }) => code);
const PRODUCTS = [
  ...divisions.map(({ id }) => id),
  ...products.filter(({ level }) => level === 'HS4' || level === 'CN8').map(({ code }) => code),
];

/**
 * Settings from an address or a saved preset. Anything unknown is left out, so that a mistyped address never
 * shows a report that looks right but is about something else.
 */
export function readChoice(from: Record<string, unknown>): Partial<Choice> {
  const choice = {
    reporter: oneOf(
      from.reporter,
      reporterOptions.map(({ value }) => value),
    ),
    flow: oneOf(from.flow, ['import', 'export']),
    partners: oneOf(from.partners, ['extra_eu', 'intra_eu', 'all']),
    measure: oneOf(from.measure, ['qty_tonnes', 'value_eur']),
    group: oneOf(from.group, ['all', ...divisions.map(({ id }) => id)]),
    product: oneOf(from.product, PRODUCTS),
    partner: oneOf(
      from.partner,
      countries.map(({ code }) => code),
    ),
    heading: oneOf(from.heading, HEADINGS),
    top: oneOf(from.top, TOP),
    from: oneOf(from.from, FIRST_YEARS),
  };
  return Object.fromEntries(Object.entries(choice).filter(([, value]) => value !== undefined));
}
