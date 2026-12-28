/** Which column of a file is which. */

export type Field =
  | 'period'
  | 'reporter'
  | 'partner'
  | 'flow'
  | 'product'
  | 'description'
  | 'value'
  | 'quantity'
  | 'indicator'
  | 'figure';

export const FIELDS: Field[] = [
  'period',
  'reporter',
  'partner',
  'flow',
  'product',
  'description',
  'value',
  'quantity',
  'indicator',
  'figure',
];

export const VALUE_UNITS = [
  { value: '1', label: 'euros' },
  { value: '1000', label: '€ thousand' },
  { value: '1000000', label: '€ million' },
  { value: '1000000000', label: '€ billion' },
];
export const QUANTITY_UNITS = [
  { value: '1', label: 'tonnes' },
  { value: '1000', label: 'thousand tonnes' },
  { value: '0.1', label: '100 kg' },
  { value: '0.001', label: 'kg' },
];

export interface Mapping {
  columns: Partial<Record<Field, string>>;
  /** For a file without a column for it: '1' for imports, '2' for exports. */
  flow: string;
  valueUnit: string;
  quantityUnit: string;
  /** What "1.234" means when nothing in the file shows it: 'decimal', 'thousands', or '' to ask. */
  unclear: '' | 'decimal' | 'thousands';
}

/** Names that people and Eurostat give to columns, the best first. In small letters, without signs. */
const NAMES: Record<Field, string[]> = {
  period: 'time_period period month date time year_month yearmonth year'.split(' '),
  reporter: 'reporter reporter_code declarant reporting_country reporter_name reporter_iso'.split(
    ' ',
  ),
  partner:
    'partner partner_code partner_country partner_name partner_iso country country_code origin destination'.split(
      ' ',
    ),
  flow: 'flow trade_flow flow_name direction trade_type import_export'.split(' '),
  product:
    'product product_code product_cn8 product_nc cn8 cn8_code cn_code hs_code commodity_code commodity code hs6 hs4 hs2 cn hs'.split(
      ' ',
    ),
  description:
    'description product_description product_name product_label commodity_description description_of_product'.split(
      ' ',
    ),
  value: [],
  quantity: [],
  indicator: ['indicators', 'indicator'],
  figure: ['obs_value'],
};

/** "Value (€ thousand)" as "value_eur_thousand". Eurostat also writes "partner:Partner". */
const plain = (header: string) =>
  (header.split(':')[0] ?? '')
    .toLowerCase()
    .replaceAll('€', ' eur ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

/** Columns that are about a value or a quantity, but aren't one. */
const DERIVED =
  /(^|_)(per|price|unit|change|growth|share|pct|percent|yoy|index|suppl\w*|rank)(_|$)|%/;
const wordsOf = (header: string) =>
  plain(header.replace(/1[.,\s]000/g, '1000').replace(/%/g, ' percent '))
    .split('_')
    .filter(Boolean);

const SCALES: Record<string, string> = {
  ...Object.fromEntries(
    ['thousand', 'thousands', '1000', '000', 'k'].map((word) => [word, '1000']),
  ),
  ...Object.fromEntries(
    ['million', 'millions', 'mio', 'mn', 'mln', 'm'].map((word) => [word, '1000000']),
  ),
  ...Object.fromEntries(['billion', 'billions', 'bn'].map((word) => [word, '1000000000'])),
};
const VALUE_WORDS = new Set('value values trade amount in of total statistical the'.split(' '));
const QUANTITY_WORDS = new Set(
  'quantity quantities qty net weight mass volume in of total the'.split(' '),
);
const TONNES = new Set(['tonnes', 'tonne', 't']);

/** The unit in the name of a column. Undefined when a word in it isn't understood: then the person is asked. */
export function valueUnitOf(header: string): string | undefined {
  let scale = '1';
  let hasEuro = false;
  for (const word of wordsOf(header)) {
    const found = /^([tkm])eur$/.exec(word)?.[1];
    if (found) {
      hasEuro = true;
      scale = found === 'm' ? '1000000' : '1000';
    } else if (/^euros?$|^eur$/.test(word)) hasEuro = true;
    else if (SCALES[word] && scale === '1') scale = SCALES[word];
    else if (!VALUE_WORDS.has(word)) return undefined;
  }
  return hasEuro ? scale : undefined;
}
export function quantityUnitOf(header: string): string | undefined {
  const words = wordsOf(header).filter((word) => !QUANTITY_WORDS.has(word));
  const [first = '', second = '', ...more] = words;
  if (more.length) return undefined;
  if (TONNES.has(first) && !second) return '1';
  if (first === 'kg' && !second) return '0.001';
  if (first === '100kg' || (first === '100' && second === 'kg')) return '0.1';
  if (first === '1000kg' || (SCALES[first] === '1000' && second === 'kg')) return '1';
  if (/^(kt|kilotonnes?)$/.test(first) && !second) return '1000';
  if (
    (SCALES[first] === '1000' && TONNES.has(second)) ||
    (TONNES.has(first) && SCALES[second] === '1000')
  )
    return '1000';
  return undefined;
}

const MEASURES = {
  value: { is: /(^|_)(value|values|amount|[tkm]?eur|euros?)(_|$)/, unit: valueUnitOf },
  quantity: {
    is: /(^|_)(quantity|qty|weight|volume|mass|tonnes?|tons?|t|kg|1?\d*kg|kt|kilotonnes?)(_|$)/,
    unit: quantityUnitOf,
  },
};

/**
 * What the columns of a file most likely are. `sure` is false when the person should look: something is missing,
 * several columns fit, or a unit isn't clear.
 */
export function guess(headers: string[]): { mapping: Mapping; sure: boolean } {
  const names = headers.map((header) => ({ header, name: plain(header) }));
  const columns: Partial<Record<Field, string>> = {};
  for (const field of FIELDS) {
    const found = NAMES[field].flatMap((known) => names.filter(({ name }) => name === known))[0];
    if (found && !Object.values(columns).includes(found.header)) columns[field] = found.header;
  }
  const units = { value: '1', quantity: '1' };
  let clear = true;
  if (columns.indicator && columns.figure) {
    // Eurostat's own files have one figure per row.
    delete columns.description;
  } else {
    delete columns.indicator;
    delete columns.figure;
    const taken = Object.values(columns);
    for (const field of ['value', 'quantity'] as const) {
      const { is, unit } = MEASURES[field];
      const fitting = names.filter(
        ({ header, name }) =>
          is.test(name) && !DERIVED.test(wordsOf(header).join('_')) && !taken.includes(header),
      );
      // One whose unit is clear comes first.
      const best = fitting.find(({ header }) => unit(header) !== undefined) ?? fitting[0];
      if (!best) continue;
      columns[field] = best.header;
      taken.push(best.header);
      units[field] = unit(best.header) ?? '1';
      clear &&= fitting.length === 1 && unit(best.header) !== undefined;
    }
  }
  // The files of the app, and those of Eurostat, never separate thousands.
  const isKnown =
    Boolean(columns.figure) || (columns.value === 'value_eur' && columns.quantity === 'qty_tonnes');
  const mapping: Mapping = {
    columns,
    flow: '1',
    valueUnit: units.value,
    quantityUnit: units.quantity,
    unclear: isKnown ? 'decimal' : '',
  };
  return { mapping, sure: isComplete(mapping) && Boolean(columns.flow) && clear };
}

export const isComplete = ({ columns }: Mapping) =>
  Boolean(
    columns.period &&
    columns.partner &&
    columns.product &&
    (columns.value ?? columns.quantity ?? (columns.indicator && columns.figure)),
  );
