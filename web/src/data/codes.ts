/** Products, countries, divisions and dates, by the names that people see. */
import groups from '../../../config/product_groups.yaml';
import { catalog } from './catalog';

export const { manifest, products, countries } = catalog();

export const divisions = (groups as { divisions: { id: string; name: string; codes: string[] }[] })
  .divisions;

/** The first and the last month of the shared base, such as "2026-09". */
export const FIRST = manifest.data_from;
export const LATEST = manifest.data_as_of;

export const divisionName = (id: string | null) =>
  divisions.find((division) => division.id === id)?.name ?? '';
export const countryName = (code: string) =>
  countries.find((country) => country.code === code)?.name ?? code;
export const reporterName = (code: string) => (code === 'EU27_2020' ? 'EU27' : countryName(code));
export const productText = (code: string) =>
  products.find((product) => product.code === code)?.description;

/** The code beginnings of a division, or the code itself. */
export const prefixesOf = (product: string) =>
  divisions.find((division) => division.id === product)?.codes ?? [product];
export const codesText = (product: string) => prefixesOf(product).join(' + ');
export const productName = (product: string) => divisionName(product) || `Product ${product}`;

/** Every 8-character code that starts with one of these. Also codes that no longer exist. */
export const detailedCodes = (prefixes: string[]) =>
  products
    .filter(
      ({ code, level }) => level === 'CN8' && prefixes.some((prefix) => code.startsWith(prefix)),
    )
    .map(({ code }) => code);

/** Codes that Eurostat added later than this month. Until then, nobody could trade under them. */
export const codesAfter = (month: string) =>
  new Set(
    products
      .filter(({ first_month }) => first_month && first_month > month)
      .map(({ code }) => code),
  );

/** "extra_eu" or "intra_eu". */
export const areaOf = (code: string) =>
  countries.find((country) => country.code === code)?.trade_area ?? code;

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
export const dateLabel = (iso: string) => dates.format(new Date(iso));
/** The newest extraction. Months before the last 13 can be from an earlier one. */
export const EXTRACTED = dateLabel(manifest.eurostat_extracted_at);

const megabytes = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
// eslint-disable-next-line app/no-figures -- the size of files
export const sizeLabel = (bytes: number) => `${megabytes.format(bytes / 1e6)} MB`;
export const countLabel = (count: number) => count.toLocaleString('en-GB');

// Codes without trade come last, and say so.
const listed = [
  ...products.filter(({ has_trade }) => has_trade),
  ...products.filter(({ has_trade }) => !has_trade),
]
  .filter(({ level }) => level === 'HS4' || level === 'CN8')
  .map(({ code, level, description, has_trade }) => ({
    value: code,
    label: has_trade ? description : `(no trade since ${FIRST.slice(0, 4)}) ${description}`,
    short: code,
    code,
    group: level === 'HS4' ? 'Headings (HS4)' : 'Detailed products (CN8)',
  }));
export const codeOptions = [
  ...listed.filter(({ group }) => group.startsWith('Headings')),
  ...listed.filter(({ group }) => !group.startsWith('Headings')),
];
const LEVEL_GROUPS: Record<string, string> = {
  HS2: 'Chapters (HS2)',
  HS4: 'Headings (HS4)',
  HS6: 'Subheadings (HS6)',
  CN8: 'Detailed products (CN8)',
};
/** Codes of every level, for Data explorer. */
export const levelOptions = Object.entries(LEVEL_GROUPS).flatMap(([wanted, group]) =>
  products
    .filter(({ level, has_trade }) => level === wanted && has_trade)
    .map(({ code, description }) => ({
      value: code,
      label: description,
      short: code,
      code,
      group,
    })),
);
/** Codes of which the shared base only has a part. */
const PARTS: Record<string, string> = { 28: '281820', 2818: '281820', 26: '2606', 87: '8708' };
export const partsText = (codes: string[]) =>
  codes.flatMap((code) => (PARTS[code] ? [`${PARTS[code]} of ${code}`] : [])).join(', ');
export const productOptions = [
  ...divisions.map(({ id, name, codes }) => ({
    value: id,
    label: name,
    code: codes.join(' + '),
    group: 'Divisions',
  })),
  ...codeOptions,
];
const byTrade = [
  ...countries.filter(({ has_trade }) => has_trade),
  ...countries.filter(({ has_trade }) => !has_trade),
];
export const countryOptions = byTrade.map(({ code, name, has_trade }) => ({
  value: code,
  label: has_trade ? name : `(no trade since ${FIRST.slice(0, 4)}) ${name}`,
  code,
}));
export const reporterOptions = [
  { value: 'EU27_2020', label: 'EU27' },
  ...countries
    .filter(({ is_reporter }) => is_reporter)
    .map(({ code, name }) => ({ value: code, label: name })),
];
