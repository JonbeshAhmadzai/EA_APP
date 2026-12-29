/** What a file has, from sql/own/profile.sql. */
import type { Row } from '../analysis/queries';

export type Kind = 'full' | 'ytd' | 'rolling' | 'half' | 'quarter' | 'month';
interface Named {
  code: string;
  name: string;
}
export interface Period {
  kind: Kind;
  /** The first month, such as "2026-01-01". */
  first: string;
  label: string;
}

export interface Profile {
  rows: number;
  /** The first and last month, such as "2024-01". */
  first: string;
  last: string;
  yearly: boolean;
  /** Digits of the codes: "2", "4", "6" or "8". */
  levels: {
    level: string;
    codes: number;
    addedUp: boolean;
    /** The part of the trade that isn't split into this level, from 0 to 1. */
    lost: number;
  }[];
  /** Codes that a level has to leave out, because the file doesn't split them. */
  notSplit: { level: string; codes: string }[];
  flows: string[];
  /** Countries, and totals such as the EU. */
  reporters: (Named & { isTotal: boolean })[];
  /** Single countries, and totals such as "Extra-EU27". */
  partners: (Named & { isTotal: boolean })[];
  products: (Named & { level: string })[];
  periods: Period[];
  /** Months or years without rows: of the whole file, of one flow, or of one group in it. */
  gaps: { flow: string; who: string; when: string; count: number }[];
  /** Partner names that the app doesn't know. */
  unknown: string[];
  unknownReporters: string[];
  /** A figure such as "1.234" of each column in which nothing shows the decimal sign. */
  unclear: string[];
  /** "extra_eu" and "intra_eu", as far as the file has them. */
  areas: string[];
  /** Trade that is in the file with different figures. */
  different: number;
  leftOut: { what: string; rows: number; example: string }[];
  repeated: number;
  hasValue: boolean;
  hasQuantity: boolean;
}

const text = (value: Row[string] | undefined) => (typeof value === 'string' ? value : '');

export function profileOf(rows: Row[]): Profile {
  const all = (what: string) =>
    rows
      .filter((row) => row.what === what)
      .map(({ code, name, n, note, lost }) => ({
        code: text(code),
        name: text(name),
        n: Number(n),
        note: text(note),
        lost: Number(lost ?? 0),
      }));
  const [span] = all('span');
  const measures = new Map(all('measure').map(({ code, n }) => [code, n > 0]));
  const byName = (a: Named, b: Named) => a.name.localeCompare(b.name, 'en');
  return {
    rows: span?.n ?? 0,
    first: span?.code ?? '',
    last: span?.name ?? '',
    yearly: span?.note === 'yearly',
    levels: all('level').map(({ code, n, note, lost }) => ({
      level: code,
      codes: n,
      addedUp: note !== '',
      lost,
    })),
    notSplit: all('not split').map(({ code, name }) => ({ level: code, codes: name })),
    flows: all('flow').map(({ code }) => code),
    reporters: all('reporter')
      .map((one) => ({ ...one, isTotal: one.note === 'total' }))
      .toSorted(byName),
    partners: all('partner')
      .map((one) => ({ ...one, isTotal: one.note === 'total' }))
      .toSorted(byName),
    products: all('product').map((one) => ({ ...one, level: one.note })),
    periods: all('period').map(({ code, name }) => {
      const [kind = '', first = ''] = code.split(' ');
      return { kind: kind as Kind, first, label: name };
    }),
    gaps: all('gap').map(({ code, name, n, note }) => ({
      flow: code,
      who: name,
      when: note,
      count: n,
    })),
    unknown: all('unknown').map(({ code }) => code),
    unknownReporters: all('unknown reporter').map(({ code }) => code),
    // The value first, as in the file.
    unclear: all('unclear')
      .toReversed()
      .map(({ name }) => name),
    areas: all('area').map(({ code }) => code),
    different: all('different')[0]?.n ?? 0,
    leftOut: all('left out').map(({ code, name, n }) => ({ what: code, example: name, rows: n })),
    repeated: all('repeated')[0]?.n ?? 0,
    hasValue: measures.get('value_eur') ?? false,
    hasQuantity: measures.get('qty_tonnes') ?? false,
  };
}
