/** The files that a report or a query is saved as. */
import { monthLabel } from '../analysis/labels';
import { BASE_URL } from '../data/base';
import { countryName, dateLabel, EXTRACTED, LATEST, reporterName } from '../data/codes';
import { logExport, type Pull } from '../data/workspace';
import type { ReportBlock } from '../report/build';
import { nameParts, settingsText } from '../reports/blocks';
import {
  countRows,
  incomplete,
  loadRows,
  MOST_ROWS,
  stepsOf,
  type ExplorerRow,
} from '../reports/load';
import { describe, MEMBERS, queryOf, type Query } from '../reports/query';
import { MIRROR, WATCH_LIST, type Choice, type ReportDefinition } from '../reports/reports';
import { csvOf, workbookOf } from './excel';
import { fileName, save } from './files';
import { record } from '../accounts/account';
import { chartImage, toBlob } from './image';
import type { ChartSpec } from '../report/charts';

export const SOURCE = `Source: Eurostat Comext DS-045409, data as of ${monthLabel(LATEST)}, last extracted ${EXTRACTED}`;

const pullLines = (pulls: Pull[]): [string, string][] =>
  pulls.map(({ name, extracted }) => [
    'Extracted by you',
    `${name}, from Eurostat on ${dateLabel(extracted)}`,
  ]);

const about = (lines: [string, string][], pulls: Pull[]): [string, string][] => [
  ...lines,
  ['Data as of', monthLabel(LATEST)],
  ['Last extracted from Eurostat', EXTRACTED],
  ...pullLines(pulls),
  ['Source', 'Eurostat Comext, dataset DS-045409, EU trade since 1988 by HS2-4-6 and CN8'],
  ['Source address', 'https://ec.europa.eu/eurostat/databrowser/product/view/ds-045409'],
  ['Figures of the app', `${BASE_URL}/manifest.json`],
  ['Empty cells', 'No trade was recorded. A change is also left out when the earlier figure is 0.'],
  [
    'Flags',
    'hidden_product: the exact product is confidential. hidden_partner: the partner is confidential. Set by the app, because Eurostat publishes no flags for this dataset.',
  ],
  [
    'Confidential products',
    'They are counted in codes that end in XX. Eurostat doesn’t say what they are.',
  ],
  ['App version', __APP_VERSION__],
  ['Exported', new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'],
];

const DATA_LEFT_OUT: [string, string] = [
  'Sheet data',
  `Left out, because it would have more than ${MOST_ROWS.toLocaleString('en-GB')} rows. Export one product group at a time to get it.`,
];

export async function exportReport({
  report,
  choice,
  blocks,
  pulls,
}: {
  report: ReportDefinition;
  choice: Choice;
  blocks: { block: ReportBlock; sentences: string[] }[];
  pulls: Pull[];
}): Promise<{ name: string; complete: boolean }> {
  // The rows behind the report, also those that only the 12-month average uses.
  const from = stepsOf(report, choice)
    .map(({ need }) => need.first)
    .toSorted()[0];
  const base = queryOf(report, choice);
  const query = { ...base, from: from ?? base.from };
  const complete = (await countRows(query)) <= MOST_ROWS;
  const metadata: [string, string][] = [
    ['Report', report.title],
    ['Settings', settingsText(report, choice)],
    ['Reporter', query.reporter === MEMBERS ? 'Each member state' : reporterName(query.reporter)],
    ['Flow', `${choice.flow}s`],
    ['Unit of the reports', choice.measure === 'value_eur' ? '€ thousand' : 'tonnes'],
    ['Unit of the sheet data', 'value_eur in euros, qty_tonnes in tonnes'],
    ...(complete ? [] : [DATA_LEFT_OUT]),
    ...(report.letter === 'D'
      ? [
          ['★', `Watch list, always shown: ${WATCH_LIST.map(countryName).join(', ')}`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(report.inputs.includes('partner') && MIRROR.includes(choice.partner)
      ? [
          [
            'Note',
            `${countryName(choice.partner)} doesn’t report to Comext. These figures are what EU countries declare.`,
          ] as [string, string],
        ]
      : []),
  ];
  const content = await workbookOf({
    blocks,
    measure: choice.measure,
    rows: complete ? await loadRows(query) : undefined,
    metadata: about(metadata, pulls),
    source: SOURCE,
  });
  const name = fileName(nameParts(report, choice), 'xlsx');
  save(name, content);
  record('exported', name);
  await logExport(name);
  return { name, complete };
}

export async function exportQuery(
  query: Query,
  rows: ExplorerRow[],
  pulls: Pull[],
  kind: 'csv' | 'xlsx',
  descriptions: boolean,
): Promise<string> {
  const warning = incomplete(query, pulls);
  const name = fileName(
    [
      'Data',
      query.products.length > 3
        ? `${String(query.products.length)} products`
        : query.products.join('-'),
      query.reporter === MEMBERS ? 'Member states' : reporterName(query.reporter),
      query.flow === 'import' ? 'Imports' : 'Exports',
    ],
    kind,
    warning ? `${query.to}-incomplete` : query.to,
  );
  const metadata = about(
    [
      ['Query', describe(query)],
      ['Products', query.products.join(', ')],
      ['Partners', query.partners.map(countryName).join(', ') || 'All partners'],
      ['Units', 'value_eur in euros, qty_tonnes in tonnes'],
      ...(warning ? [['Incomplete months', warning] as [string, string]] : []),
    ],
    pulls,
  );
  save(
    name,
    kind === 'csv'
      ? csvOf(rows, descriptions)
      : await workbookOf({ rows, descriptions, metadata, source: SOURCE }),
  );
  record('exported', name);
  await logExport(name);
  return name;
}

export async function exportChart(
  parts: string[],
  title: string,
  spec: ChartSpec,
): Promise<string> {
  const name = fileName(parts, 'png');
  save(name, await toBlob(await chartImage(title, spec, SOURCE)));
  record('exported', name);
  await logExport(name);
  return name;
}
