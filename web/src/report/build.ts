/** Turns the rows of a query into the tables, charts and sentences of a report. */
import {
  blockFindings,
  detailFindings,
  focusFindings,
  totalsFindings,
  trendFindings,
  type Context,
  type Finding,
  type Partners,
} from '../analysis/findings';
import { formatAmount, formatChange, formatShare, type Measure } from '../analysis/format';
import { labels, monthLabel, ytdName, type PeriodColumn } from '../analysis/labels';
import type { Row } from '../analysis/queries';
import { unit, values, type ChartSpec } from './charts';
import type { TableColumn, TableRow } from './ReportTable';

export interface BlockTable {
  caption: string;
  nameHeader: string;
  columns: TableColumn[];
  rows: TableRow[];
}

export interface ReportBlock {
  id: string;
  title: string;
  /** The codes behind the block. */
  codes?: string;
  /** The figures. The cells of the tables point to them. */
  rows: Row[];
  tables: BlockTable[];
  chart?: { title: string; spec: ChartSpec };
  /** For long tables by month. */
  chartFirst?: boolean;
  findings: Finding[];
}

type Settings = Omit<Context, 'trade'>;

const number = (row: Row, column: string) => {
  const value = row[column];
  return typeof value === 'number' ? value : null;
};
const text = (value: Row[string]) => (typeof value === 'string' ? value : '');

function shown(row: Row, column: string, measure: Measure): string {
  if (column.startsWith('pct_')) return formatChange(number(row, column));
  if (column.startsWith('share_')) return formatShare(number(row, column));
  return formatAmount(number(row, column), measure);
}

const SUMMARY: PeriodColumn[] = [
  'y2',
  'y1',
  'y',
  'ytd_prior',
  'ytd_current',
  'pct_year',
  'pct_ytd',
];

function periodTable(
  rows: Row[],
  settings: Settings,
  ids: PeriodColumn[],
  names: Omit<BlockTable, 'columns' | 'rows'>,
  sorted = true,
): BlockTable {
  const header = labels(settings.latest);
  return {
    ...names,
    columns: ids.map((id) => ({
      id,
      header: header[id],
      main: sorted && id === 'y',
      gap: id === 'ytd_prior' || id === 'pct_year' || id === 'share_y',
    })),
    rows: rows.map((row, index) => ({
      id: String(index),
      name: text(row.name ?? null),
      link: row.kind === 'division' ? text(row.code ?? null) : undefined,
      kind: row.kind === 'rest' || row.kind === 'total' ? row.kind : undefined,
      watched: row.watched === true,
      cells: ids.map((column) => ({
        text: shown(row, column, settings.measure),
        from: { row: index, column },
      })),
    })),
  };
}

const named = (rows: Row[]) =>
  rows.filter((row) => row.kind === 'partner' || row.kind === 'reporter');
const nameList = (rows: Row[]) => rows.map((row) => text(row.name ?? null));

/** Reports A and F: partners in rows, periods in columns. */
export function summaryBlock(
  rows: Row[],
  settings: Settings,
  block: { id: string; title: string; codes?: string; partners: Partners },
): ReportBlock {
  const header = labels(settings.latest);
  const top = named(rows);
  return {
    ...block,
    rows,
    tables: [periodTable(rows, settings, SUMMARY, { caption: block.title, nameHeader: 'Partner' })],
    chart: top.length
      ? {
          title: `${block.title}: largest partners, ${unit(settings.measure)}`,
          spec: {
            type: 'columns',
            measure: settings.measure,
            categories: nameList(top),
            series: (['y', 'ytd_prior', 'ytd_current'] as const).map((column) => ({
              name: header[column],
              values: values(top, column),
            })),
          },
        }
      : undefined,
    findings: blockFindings(rows, { ...settings, trade: { partners: block.partners } }),
  };
}

export function totalsBlock(rows: Row[], settings: Settings): ReportBlock {
  const title = 'Totals';
  return {
    id: 'totals',
    title,
    rows,
    tables: [
      periodTable(rows, settings, SUMMARY, { caption: title, nameHeader: 'Trade area' }, false),
    ],
    findings: totalsFindings(rows, settings),
  };
}

/** Report B: months in rows with a heading per year, and partners in columns. */
export function trendBlock(
  rows: Row[],
  settings: Settings,
  block: { title: string; codes: string; partners: Partners },
): ReportBlock {
  const { latest, measure } = settings;
  const indexed = rows.map((row, index) => ({ row, index }));
  const part = (section: string) => indexed.filter(({ row }) => row.section === section);
  const byPeriod = [...Map.groupBy(part('month'), ({ row }) => text(row.period ?? null))];
  const first = byPeriod[0]?.[1] ?? [];
  const cell = ({ row, index }: { row: Row; index: number }) => ({
    text: formatAmount(number(row, 'amount'), measure),
    from: { row: index, column: 'amount' },
  });

  const months = byPeriod.flatMap(([period, cells]): TableRow[] => {
    const line = {
      id: period,
      name: monthLabel(period).slice(0, 3),
      cells: cells.map(cell),
    };
    const year = period.slice(0, 4);
    return period.endsWith('-01')
      ? [{ id: `year-${year}`, name: year, kind: 'heading', cells: [] }, line]
      : [line];
  });
  const years = [...new Set(part('ytd').map(({ row }) => text(row.period ?? null)))];
  const partners = Map.groupBy(part('ytd'), ({ row }) => text(row.name ?? null));
  const charted = first.filter(({ row }) => row.kind === 'partner');

  return {
    ...block,
    rows,
    id: 'trend',
    chartFirst: true,
    tables: [
      {
        caption: `${block.title} by month`,
        nameHeader: 'Month',
        columns: first.map(({ row }) => ({
          id: text(row.code ?? null) || text(row.kind ?? null),
          header: text(row.name ?? null),
        })),
        rows: months,
      },
      {
        caption: `${block.title}: ${ytdName(latest)} of each year`,
        nameHeader: 'Partner',
        columns: years.map((year) => ({ id: year, header: `${ytdName(latest)} ${year}` })),
        rows: [...partners].map(([name, cells]) => {
          const kind = cells[0]?.row.kind;
          return {
            id: name,
            name,
            kind: kind === 'rest' || kind === 'total' ? kind : undefined,
            cells: cells.map(cell),
          };
        }),
      },
    ],
    chart: charted.length
      ? {
          title: `${block.title}: largest partners by month`,
          spec: {
            type: 'lines',
            measure,
            categories: byPeriod.map(([period]) => monthLabel(period)),
            series: charted.map(({ row }) => ({
              name: text(row.name ?? null),
              values: part('month')
                .filter((one) => one.row.kind === 'partner' && one.row.code === row.code)
                .map((one) => number(one.row, 'amount')),
            })),
          },
        }
      : undefined,
    findings: trendFindings(rows, { ...settings, trade: { partners: block.partners } }),
  };
}

/** Report C: one row per month. */
export function detailBlock(
  rows: Row[],
  settings: Settings,
  block: { title: string; codes: string; partner: string; price: boolean },
): ReportBlock {
  const columns = [
    { id: 'qty_tonnes', header: 'Tonnes' },
    { id: 'value_eur', header: '€ thousand' },
    ...(block.price ? [{ id: 'eur_per_tonne', header: '€/t' }] : []),
  ];
  const unit = settings.measure === 'value_eur' ? '€ thousand' : 'Tonnes';
  return {
    ...block,
    rows,
    id: 'detail',
    chartFirst: true,
    tables: [
      {
        caption: block.title,
        nameHeader: 'Month',
        columns,
        rows: rows.map((row, index) => ({
          id: text(row.period ?? null),
          name: monthLabel(text(row.period ?? null)),
          cells: columns.map(({ id }) => ({
            text: formatAmount(number(row, id), id === 'value_eur' ? 'value_eur' : 'qty_tonnes'),
            from: { row: index, column: id },
          })),
        })),
      },
    ],
    chart: {
      title: `${block.title} by month`,
      spec: {
        type: 'average',
        measure: settings.measure,
        categories: rows.map((row) => monthLabel(text(row.period ?? null))),
        monthly: { name: unit, values: values(rows, settings.measure) },
        average: { name: '12-month average', values: values(rows, 'average_12_months') },
      },
    },
    findings: detailFindings(rows, { ...settings, trade: { partner: block.partner } }),
  };
}

/** Report D: one block per detailed product, with shares. */
export function shareBlocks(
  all: Row[],
  settings: Settings,
  describe: (code: string) => string,
  partners: Partners,
): ReportBlock[] {
  const header = labels(settings.latest);
  return [...Map.groupBy(all, (row) => text(row.block ?? null))].map(([code, rows]) => {
    const chosen = rows.filter((row) => row.charted === true);
    const total = rows.find((row) => row.kind === 'total') ?? {};
    return {
      id: code.replace(' ', '-'),
      title: code,
      codes: describe(code),
      rows,
      tables: [
        periodTable(
          rows,
          settings,
          ['y', 'ytd_prior', 'ytd_current', 'pct_ytd', 'share_y', 'share_ytd'],
          { caption: `${code}, with market shares`, nameHeader: 'Partner' },
        ),
      ],
      chart: {
        title: `${code}: market shares`,
        spec: {
          type: 'shares',
          categories: [header.y, header.ytd_current],
          series: chosen.map((row) => ({
            name: text(row.name ?? null),
            values: [number(row, 'share_y'), number(row, 'share_ytd')],
          })),
          rest: {
            name: 'All others',
            values: [number(total, 'others_y'), number(total, 'others_ytd')],
          },
        },
      },
      findings: blockFindings(rows, { ...settings, trade: { partners } }),
    };
  });
}

export function destinationsBlock(
  rows: Row[],
  settings: Settings,
  block: { title: string; codes: string; partner: string },
): ReportBlock {
  const top = named(rows);
  return {
    ...block,
    rows,
    id: 'destinations',
    tables: [
      periodTable(rows, settings, ['y2', 'y1', 'y', 'ytd_prior', 'ytd_current', 'pct_ytd'], {
        caption: block.title,
        nameHeader: 'Member state',
      }),
    ],
    chart: top.length
      ? {
          title: `${block.title}, ${labels(settings.latest).y}, ${unit(settings.measure)}`,
          spec: {
            type: 'bars',
            measure: settings.measure,
            categories: nameList(top),
            values: values(top, 'y'),
          },
        }
      : undefined,
    findings: blockFindings(rows, { ...settings, trade: { partner: block.partner } }),
  };
}

export function focusBlock(
  rows: Row[],
  settings: Settings,
  block: { title: string; partner: string },
): ReportBlock {
  return {
    ...block,
    rows,
    id: 'focus',
    tables: [
      periodTable(rows, settings, SUMMARY, { caption: block.title, nameHeader: 'Division' }, false),
    ],
    findings: focusFindings(rows, { ...settings, trade: { partner: block.partner } }),
  };
}
