/** The files that a person gets: figures straight from Eurostat, and analyses of their own file. */
import { reporterName } from '../data/codes';
import { codesAt, type LiveQuery, type LiveRow } from '../data/eurostat';
import { fileName, save } from '../exports/files';
import { record } from '../accounts/account';
import { csvText, dataWorkbook, workbookOf } from '../exports/excel';
import type { ChartSpec } from '../report/charts';
import type { ReportBlock } from '../report/build';
import type { Measure } from '../analysis/format';
import { partnerText } from '../reports/query';

const now = () => `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;

const COLUMNS: { key: keyof LiveRow; width: number; numFmt?: string }[] = [
  { key: 'period', width: 10 },
  { key: 'reporter', width: 12 },
  { key: 'reporter_name', width: 16 },
  { key: 'partner', width: 9 },
  { key: 'partner_name', width: 26 },
  { key: 'flow', width: 9 },
  { key: 'level', width: 7 },
  { key: 'product', width: 12 },
  { key: 'description', width: 60 },
  { key: 'value_eur', width: 16, numFmt: '#,##0' },
  { key: 'qty_tonnes', width: 14, numFmt: '#,##0.000' },
];
const columnsFor = (descriptions: boolean) =>
  COLUMNS.filter(({ key }) => descriptions || key !== 'description');

export const liveCsv = (rows: LiveRow[], descriptions: boolean): Blob =>
  csvText(
    columnsFor(descriptions).map(({ key }) => key),
    rows as unknown as Record<string, string | number | null>[],
  );

export function liveName({ level, products, reporters, flows, from, to }: LiveQuery, kind: string) {
  return fileName(
    [
      'Eurostat',
      level,
      products.length > 3 ? `${String(products.length)} products` : products.join('-'),
      reporters.length > 2
        ? `${String(reporters.length)} reporters`
        : reporters.map(reporterName).join('-'),
      flows.length > 1 ? 'Imports-Exports' : flows[0] === 'export' ? 'Exports' : 'Imports',
      from,
    ],
    kind,
    to,
  );
}

export async function saveLive(
  query: LiveQuery,
  rows: LiveRow[],
  descriptions: boolean,
  at: string,
  kind: 'csv' | 'xlsx',
): Promise<string> {
  const name = liveName(query, kind);
  const content =
    kind === 'csv'
      ? liveCsv(rows, descriptions)
      : await dataWorkbook(
          columnsFor(descriptions),
          rows as unknown as Record<string, string | number | null>[],
          [
            ['Asked from Eurostat', at],
            ['Product level', query.level],
            ['Products', codesAt(query.level, query.products).join(', ')],
            ['Partners', query.partners.map(partnerText).join(', ') || 'All partners'],
            ['Reporters', query.reporters.map(reporterName).join(', ')],
            ['Months', `${query.from} to ${query.to}`],
            ['Units', 'value_eur in euros, qty_tonnes in tonnes'],
            [
              'Product levels',
              'Eurostat publishes the figures of HS2, HS4, HS6 and CN8 codes itself. Nothing was added up.',
            ],
            ['Missing rows', 'No trade was recorded, or Eurostat had not published the month yet.'],
            [
              'Source',
              'Eurostat Comext, dataset DS-045409, EU trade since 1988 by HS2-4-6 and CN8',
            ],
            ['App version', __APP_VERSION__],
          ],
        );
  save(name, content);
  record('exported', name);
  return name;
}

export async function saveAnalysis(
  title: string,
  blocks: ReportBlock[],
  measure: Measure,
  settings: [string, string][],
  file: string,
): Promise<string> {
  const name = fileName(
    ['Analysis', title, file.replace(/\.\w+$/, '')],
    'xlsx',
    now().slice(0, 10),
  );
  record('exported', 'Excel report of an own file');
  save(
    name,
    await workbookOf({
      blocks: blocks.map((block) => ({ block, sentences: block.findings.map(({ text }) => text) })),
      measure,
      rows: undefined,
      metadata: [
        ['Analysis', title],
        ['File', file],
        ...settings,
        ['Figures', 'All figures come from this file. The app didn’t check them against Eurostat.'],
        [
          'Empty cells',
          'No trade was recorded. A change is also left out when the earlier figure is 0.',
        ],
        ['App version', __APP_VERSION__],
        ['Made', now()],
      ],
      source: `Figures: ${file}`,
    }),
  );
  return name;
}

export async function saveChart(parts: string[], title: string, spec: ChartSpec, file: string) {
  const { chartImage, toBlob } = await import('../exports/image');
  record('exported', 'Picture of a chart of an own file');
  save(
    fileName(['Chart', ...parts], 'png', now().slice(0, 10)),
    await toBlob(await chartImage(title, spec, `Figures: ${file}`)),
  );
}
