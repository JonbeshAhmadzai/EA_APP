/** The analyses of a person's own file, and their options. */
import type { Measure } from '../analysis/format';
import type { Kind, Profile } from './profile';

export type AnalysisId =
  | 'overview'
  | 'partners'
  | 'products'
  | 'reporters'
  | 'share'
  | 'growth'
  | 'country'
  | 'trend'
  | 'price'
  | 'balance'
  | 'pivot'
  | 'concentration';

export type By = 'partner' | 'product' | 'reporter';
export type Side = By | 'period' | 'flow';
export type Show = 'amount' | 'share_row' | 'share_column' | 'share_all';

export interface Options {
  level: string;
  flow: string;
  /** One reporter, or 'members' for every country, without totals such as the EU. */
  reporter: string;
  measure: Measure;
  descriptions: boolean;
  top: number;
  /** None means every single country. */
  partners: string[];
  /** None means all of them. */
  products: string[];
  kind: Kind;
  first: string;
  last: string;
  by: By;
  /** The country of 'country'. */
  partner: string;
  rows: Side;
  columns: Side;
  show: Show;
}

type Option = 'by' | 'partner' | 'pivot' | 'top' | 'flow' | 'reporter' | 'partners' | 'measure';

export interface Analysis {
  id: AnalysisId;
  title: string;
  question: string;
  /** The options that change it, besides the level, the products, the periods and the descriptions. */
  options: Option[];
  /** The kind of period that it starts with, instead of years. */
  kind?: Kind;
}

const USUAL: Option[] = ['top', 'flow', 'reporter', 'partners', 'measure'];
export const analyses: Analysis[] = [
  {
    id: 'overview',
    title: 'Full report',
    question: 'Everything that matters in this file, on one page',
    options: USUAL,
  },
  {
    id: 'partners',
    title: 'Top partners',
    question: 'Which countries trade the most?',
    options: USUAL,
  },
  {
    id: 'products',
    title: 'Top products',
    question: 'Which codes are the largest?',
    options: USUAL,
  },
  {
    id: 'share',
    title: 'Market share',
    question: 'Who has which share, and who gains?',
    options: ['by', ...USUAL],
  },
  {
    id: 'growth',
    title: 'Growth rates',
    question: 'What grows and what falls?',
    options: ['by', ...USUAL],
  },
  {
    id: 'country',
    title: 'Country focus',
    question: 'Everything about one country',
    options: ['partner', 'top', 'reporter', 'measure'],
  },
  {
    id: 'trend',
    title: 'Trend',
    question: 'How does it develop over time?',
    options: ['by', 'flow', 'reporter', 'partners', 'measure'],
    kind: 'month',
  },
  {
    id: 'price',
    title: 'Price per tonne',
    question: 'What does a tonne cost, by country or product?',
    options: ['by', 'top', 'flow', 'reporter', 'partners', 'measure'],
  },
  {
    id: 'balance',
    title: 'Trade balance',
    question: 'Imports against exports',
    options: ['top', 'reporter', 'partners', 'measure'],
  },
  {
    id: 'pivot',
    title: 'Pivot table',
    question: 'Choose what goes in rows and columns',
    options: ['pivot', ...USUAL],
  },
  {
    id: 'concentration',
    title: 'Dependence',
    question: 'How much depends on a few countries?',
    options: USUAL,
  },
  {
    id: 'reporters',
    title: 'EU countries',
    question: 'Which EU countries trade the most?',
    options: ['top', 'flow', 'partners', 'measure'],
  },
];

export function analysisOf(id: AnalysisId): Analysis {
  const analysis = analyses.find((one) => one.id === id);
  if (!analysis) throw new Error(`There is no analysis ${id}`);
  return analysis;
}

export const LEVEL_NAMES: Record<string, string> = { 2: 'HS2', 4: 'HS4', 6: 'HS6', 8: 'CN8' };
export const EU = 'EU27_2020';
/** A level that leaves out less than this can still be the first one shown. The page names what is missing. */
const LOST = 0.001;
export const losesTrade = (level: Profile['levels'][number]) => level.lost > LOST;

const members = ({ reporters }: Profile) => reporters.filter(({ isTotal }) => !isTotal);
export const hasMembers = (profile: Profile) => members(profile).length > 1;
const countries = ({ partners }: Profile) => partners.filter(({ isTotal }) => !isTotal);

/** Whether a period of this kind has the same one a year earlier. */
const comparable = ({ periods }: Profile) =>
  periods.some(({ kind, first }) => {
    const year = String(Number(first.slice(0, 4)) - 1);
    return periods.some((one) => one.kind === kind && one.first === year + first.slice(4));
  });

/** Why the file can't answer this, if it can't. */
export function obstacle(id: AnalysisId, profile: Profile): string | undefined {
  if (id === 'balance' && profile.flows.length < 2)
    return `The file only has ${profile.flows[0] === '1' ? 'imports' : 'exports'}`;
  if (id === 'reporters' && !hasMembers(profile)) return 'The file has only one reporter';
  if (id === 'price' && !(profile.hasValue && profile.hasQuantity))
    return 'This needs both euros and tonnes';
  if (id === 'growth' && !comparable(profile)) return 'This needs at least two years';
  if ((id === 'country' || id === 'concentration') && countries(profile).length < 2)
    return 'This needs several countries';
  return undefined;
}

const STARTS: Record<Kind, number> = {
  full: 3,
  ytd: 3,
  rolling: 3,
  half: 4,
  quarter: 8,
  month: 24,
};
export const periodsOf = ({ periods }: Profile, kind: Kind) =>
  periods.filter((period) => period.kind === kind);

/** "Jan–Sep" of "Jan–Sep 2026". */
const withoutYear = (label: string) => label.replace(/ \d{4}$/, '');

/** The kinds of period that the file has. */
export function kindsOf(profile: Profile): { value: Kind; label: string }[] {
  const [ytd] = periodsOf(profile, 'ytd');
  const names: [Kind, string][] = [
    ['full', 'Full years'],
    ['ytd', `${withoutYear(ytd?.label ?? '')} of each year`],
    ['rolling', '12 months up to the last'],
    ['half', 'Half-years'],
    ['quarter', 'Quarters'],
    ['month', 'Months'],
  ];
  return names
    .filter(([kind]) => periodsOf(profile, kind).length)
    .map(([value, label]) => ({ value, label }));
}

/** The newest figures that can be compared with a year earlier. */
function usualKind(profile: Profile): Kind {
  const several = (['ytd', 'full', 'rolling'] as const).find(
    (kind) => periodsOf(profile, kind).length > 1,
  );
  return several ?? kindsOf(profile)[0]?.value ?? 'month';
}

/** Whether an analysis has a line for each reporter. */
export const comparesReporters = (
  id: AnalysisId,
  { by, rows, columns }: Pick<Options, 'by' | 'rows' | 'columns'>,
  profile: Profile,
) =>
  hasMembers(profile) &&
  ((analysisOf(id).options.includes('by') && by === 'reporter') ||
    (id === 'pivot' && (rows === 'reporter' || columns === 'reporter')));

/** The person's choices, without those that this file or this analysis doesn't have. */
export function optionsFor(
  { id, kind: ownKind }: Analysis,
  profile: Profile,
  chosen: Partial<Options>,
): Options {
  const single = countries(profile);
  const known = <T>(value: T | undefined, list: readonly T[], otherwise: T) =>
    value !== undefined && list.includes(value) ? value : otherwise;
  const codes = profile.reporters.map(({ code }) => code);
  const level = known(
    chosen.level,
    profile.levels.map((one) => one.level),
    // The most detailed one that has the trade.
    (profile.levels.findLast((one) => !losesTrade(one)) ?? profile.levels[0])?.level ?? '8',
  );
  const kinds = kindsOf(profile).map(({ value }) => value);
  const kind = known(
    chosen.kind,
    kinds,
    ownKind && kinds.includes(ownKind) ? ownKind : usualKind(profile),
  );
  const periods = periodsOf(profile, kind).map(({ first }) => first);
  const last = known(chosen.last, periods, periods.at(-1) ?? '');
  const until = periods.filter((period) => period <= last);
  const first = known(chosen.first, until, until.slice(-STARTS[kind])[0] ?? last);
  const partners = (chosen.partners ?? []).filter((code) =>
    profile.partners.some((one) => one.code === code),
  );
  const start = single.find(({ code }) => code === 'CN') ?? single[0];
  const sides: Side[] = ['partner', 'product', 'reporter', 'period', 'flow'];
  const by = known<By>(
    chosen.by,
    hasMembers(profile) ? ['partner', 'product', 'reporter'] : ['partner', 'product'],
    'partner',
  );
  const rows = known(chosen.rows, sides, 'partner');
  const columns = known(chosen.columns, sides, 'product');
  return {
    level,
    kind,
    first,
    last,
    flow: known(chosen.flow, profile.flows, profile.flows[0] ?? '1'),
    // Reporters are compared with each other, not with the EU as a whole.
    reporter:
      id === 'reporters' ||
      comparesReporters(id, { by, rows, columns: chosen.columns ?? 'product' }, profile)
        ? 'members'
        : known(
            chosen.reporter,
            hasMembers(profile) ? [...codes, 'members'] : codes,
            codes.includes(EU)
              ? EU
              : hasMembers(profile)
                ? 'members'
                : (members(profile)[0]?.code ?? codes[0] ?? ''),
          ),
    measure:
      chosen.measure === 'value_eur' || !profile.hasQuantity
        ? profile.hasValue
          ? 'value_eur'
          : 'qty_tonnes'
        : 'qty_tonnes',
    descriptions: chosen.descriptions ?? true,
    top: chosen.top ?? 10,
    // A file with totals only: one of them, because they can overlap.
    partners:
      partners.length || single.length ? partners : profile.partners.slice(0, 1).map((p) => p.code),
    products: (chosen.products ?? []).filter((code) =>
      profile.products.some((one) => one.level === level && one.code === code),
    ),
    by,
    partner: known(
      chosen.partner,
      single.map(({ code }) => code),
      start?.code ?? '',
    ),
    rows,
    // The same thing on both sides says nothing.
    columns: columns === rows ? (rows === 'period' ? 'partner' : 'period') : columns,
    show: chosen.show ?? 'amount',
  };
}

/** A total overlaps with its countries, and with other totals. So it is chosen alone. */
export function withPartner(profile: Profile, before: string[], next: string[]): string[] {
  const isTotal = (code: string) =>
    profile.partners.some((one) => one.code === code && one.isTotal);
  const added = next.find((code) => !before.includes(code));
  if (added === undefined) return next;
  return isTotal(added) ? [added] : next.filter((code) => !isTotal(code));
}
