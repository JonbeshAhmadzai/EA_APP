/** The blocks of a report, from the answers to its queries. */
import type { Row } from '../analysis/queries';
import {
  codesText,
  countryName,
  divisionName,
  LATEST,
  productName,
  productText,
  reporterName,
} from '../data/codes';
import {
  destinationsBlock,
  detailBlock,
  focusBlock,
  shareBlocks,
  summaryBlock,
  totalsBlock,
  trendBlock,
  type ReportBlock,
} from '../report/build';
import type { Choice, ReportDefinition } from './reports';

/** The settings in words: "EU27 imports, Extra-EU, Extrusions, tonnes". */
export function settingsText({ letter, inputs }: ReportDefinition, choice: Choice): string {
  const areas = { extra_eu: 'Extra-EU', intra_eu: 'Intra-EU', all: 'all partners' };
  return [
    `${letter === 'E' ? 'Member states' : reporterName(choice.reporter)} ${choice.flow}s`,
    inputs.includes('partners') && areas[choice.partners],
    inputs.includes('partner') && countryName(choice.partner),
    inputs.includes('group') &&
      (choice.group === 'all' ? 'all product groups' : divisionName(choice.group)),
    inputs.includes('product') && productName(choice.product),
    inputs.includes('heading') && choice.heading,
    inputs.includes('top') && `top ${choice.top}`,
    inputs.includes('from') && `since ${choice.from}`,
    choice.measure === 'value_eur' ? '€ thousand' : 'tonnes',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Only the settings that a report uses. */
export function usedChoice({ letter, inputs }: ReportDefinition, choice: Choice): Partial<Choice> {
  const { flow, measure, reporter } = choice;
  return {
    flow,
    measure,
    ...(letter !== 'E' && { reporter }),
    ...Object.fromEntries(inputs.map((input) => [input, choice[input]])),
  };
}

/** So that the same figures give the same objects, and charts are not drawn again. */
const made = new WeakMap<Row[], Map<string, ReportBlock[]>>();

/** The blocks of one answer. `id` is that of its query. */
export function blocksOf(
  report: ReportDefinition,
  id: string,
  rows: Row[],
  choice: Choice,
  price: boolean,
): ReportBlock[] {
  const known = made.get(rows) ?? new Map<string, ReportBlock[]>();
  made.set(rows, known);
  const key = JSON.stringify([report.id, id, choice, price]);
  const blocks = known.get(key) ?? makeBlocks(report, id, rows, choice, price);
  known.set(key, blocks);
  return blocks;
}

function makeBlocks(
  { letter }: ReportDefinition,
  id: string,
  rows: Row[],
  choice: Choice,
  price: boolean,
): ReportBlock[] {
  const settings = { latest: LATEST, measure: choice.measure, flow: choice.flow };
  const { partners } = choice;
  const product = { title: productName(choice.product), codes: codesText(choice.product) };
  const partner = countryName(choice.partner);
  const direction = choice.flow === 'import' ? 'from' : 'to';
  switch (letter) {
    case 'A':
      return [
        summaryBlock(rows, settings, {
          id,
          title: divisionName(id),
          codes: codesText(id),
          partners,
        }),
      ];
    case 'B':
      return [trendBlock(rows, settings, { ...product, partners })];
    case 'C':
      return [
        detailBlock(rows, settings, {
          title: `${product.title} ${direction} ${partner}`,
          codes: productText(choice.product) ?? codesText(choice.product),
          partner,
          price,
        }),
      ];
    case 'D':
      return shareBlocks(
        rows,
        settings,
        (code) => productText(code) ?? 'Hidden products',
        partners,
      );
    case 'E':
      return [
        destinationsBlock(rows, settings, {
          ...product,
          title: `${product.title} ${direction} ${partner}`,
          partner,
        }),
      ];
    case 'F':
      if (id === 'totals') return [totalsBlock(rows, settings)];
      return id === 'extra_eu'
        ? [summaryBlock(rows, settings, { id, title: 'Extra-EU', partners: 'extra_eu' })]
        : [
            summaryBlock(rows, settings, {
              id: 'intra_eu',
              title: 'Intra-EU',
              partners: 'intra_eu',
            }),
          ];
    case 'G':
      return [
        focusBlock(rows, settings, { title: `All divisions ${direction} ${partner}`, partner }),
      ];
  }
}

const FIGURES = ['y2', 'y1', 'y', 'ytd_prior', 'ytd_current', 'amount', 'qty_tonnes', 'value_eur'];
/** Whether any figure was published. */
export const hasTrade = (rows: Row[]) =>
  rows.some((row) => FIGURES.some((column) => typeof row[column] === 'number'));

const NAMES = {
  A: 'Summary',
  B: 'Trend',
  C: 'Detail',
  D: 'CN8',
  E: 'Destinations',
  F: 'Extra-Intra',
  G: 'Country',
};
/** The parts of a file name, such as Summary, Extrusions, EU27, Imports. */
export function nameParts({ letter }: ReportDefinition, choice: Choice): string[] {
  const partner = countryName(choice.partner);
  const product = divisionName(choice.product) || choice.product;
  const group = {
    A: [choice.group === 'all' ? 'All groups' : divisionName(choice.group)],
    B: [product],
    C: [product, partner],
    D: [choice.heading],
    E: [product, partner],
    F: [product],
    G: [partner],
  }[letter];
  return [
    NAMES[letter],
    ...group,
    letter === 'E' ? 'Member states' : reporterName(choice.reporter),
    choice.flow === 'import' ? 'Imports' : 'Exports',
  ];
}
