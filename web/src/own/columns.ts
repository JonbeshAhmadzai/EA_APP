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
];
export const QUANTITY_UNITS = [
  { value: '1', label: 'tonnes' },
  { value: '0.1', label: '100 kg' },
  { value: '0.001', label: 'kg' },
];

export interface Mapping {
  columns: Partial<Record<Field, string>>;
  /** For a file without a column for it: '1' for imports, '2' for exports. */
  flow: string;
  valueUnit: string;
  quantityUnit: string;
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
  value:
    'value_eur value_in_euros value_euro value_euros value_eur_thousand value_thousand_eur value_eur_million eur euro euros trade_value value amount'.split(
      ' ',
    ),
  quantity:
    'qty_tonnes quantity_tonnes tonnes quantity_in_100kg quantity_100kg quantity_kg quantity_in_kg qty_kg net_weight_kg net_weight weight kg qty quantity volume'.split(
      ' ',
    ),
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

const thousand = /thousand|1000|_k_|^k_|_k$|keur/;
function valueUnit(name: string) {
  if (thousand.test(name)) return '1000';
  return /million|mio|_m_|_m$/.test(name) ? '1000000' : '1';
}
function quantityUnit(name: string) {
  if (name.includes('100kg') || name.includes('100_kg')) return '0.1';
  return /kg|kilo/.test(name) ? '0.001' : '1';
}

/**
 * What the columns of a file most likely are. `sure` is false when the person should look: something is missing,
 * or a unit is not in the name of its column.
 */
export function guess(headers: string[]): { mapping: Mapping; sure: boolean } {
  const names = headers.map((header) => ({ header, name: plain(header) }));
  const columns: Partial<Record<Field, string>> = {};
  const units = { value: '', quantity: '' };
  for (const field of FIELDS) {
    // The same name first. Then one that starts with it, such as "tonnes_net".
    const found =
      NAMES[field].flatMap((known) => names.filter(({ name }) => name === known))[0] ??
      (field === 'value' || field === 'quantity'
        ? NAMES[field].flatMap((known) =>
            names.filter(({ name }) => name.startsWith(`${known}_`)),
          )[0]
        : undefined);
    if (!found || Object.values(columns).includes(found.header)) continue;
    columns[field] = found.header;
    if (field === 'value' || field === 'quantity') units[field] = found.name;
  }
  // Eurostat's own files have one figure per row.
  if (columns.indicator && columns.figure) {
    delete columns.value;
    delete columns.quantity;
  } else {
    delete columns.indicator;
    delete columns.figure;
  }
  const mapping = {
    columns,
    flow: '1',
    valueUnit: valueUnit(units.value),
    quantityUnit: quantityUnit(units.quantity),
  };
  const known =
    (!columns.value || /eur/.test(units.value)) &&
    (!columns.quantity || /tonne|kg|kilo/.test(units.quantity));
  return { mapping, sure: isComplete(mapping) && Boolean(columns.flow) && known };
}

export const isComplete = ({ columns }: Mapping) =>
  Boolean(
    columns.period &&
    columns.partner &&
    columns.product &&
    (columns.value ?? columns.quantity ?? (columns.indicator && columns.figure)),
  );
