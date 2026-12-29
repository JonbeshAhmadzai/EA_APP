/** Excel files, laid out as in section 6.6 of the brief. */
import type { Workbook, Worksheet } from 'exceljs';
import { shownAmount, type Measure } from '../analysis/format';
import { productText } from '../data/codes';
import type { ExplorerRow } from '../reports/load';
import type { BlockTable, ReportBlock } from '../report/build';
import { chartImage, heightOf, WIDTH } from './image';

const WHOLE = '#,##0';
const PERCENT = '0.0%';
const HEAD = 'FF00264C';
const TOTAL = 'FFEAE8F4';
/** The size of an empty cell in Excel, in pixels. */
const CELL = { width: 64, height: 20 };

const fill = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } }) as const;

function styleHeader(sheet: Worksheet, row: number, columns: number) {
  for (let column = 1; column <= columns; column += 1) {
    const cell = sheet.getCell(row, column);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill(HEAD);
    cell.alignment = {
      horizontal: column === 1 ? 'left' : 'right',
      vertical: 'middle',
      wrapText: true,
    };
  }
  sheet.getRow(row).height = 32;
}

const measureOf = (column: string, measure: Measure): Measure =>
  column === 'value_eur'
    ? column
    : /^(qty_tonnes|eur_per_tonne|partners|place|index_hhi)$/.test(column)
      ? 'qty_tonnes'
      : measure;

/** Writes a table from row `start`, and returns the row after it. Every number is the one that the app shows. */
function writeTable(
  sheet: Worksheet,
  start: number,
  { nameHeader, columns, rows }: BlockTable,
  figures: ReportBlock['rows'],
  measure: Measure,
): number {
  sheet.getRow(start).values = [nameHeader, ...columns.map(({ header }) => header)];
  styleHeader(sheet, start, columns.length + 1);
  rows.forEach(({ name, kind, watched, cells }, index) => {
    // eslint-disable-next-line app/no-figures -- a row number
    const row = sheet.getRow(start + 1 + index);
    row.getCell(1).value = watched ? `${name} ★` : name;
    cells.forEach(({ from }, column) => {
      const value = figures[from.row]?.[from.column];
      const cell = row.getCell(column + 2);
      if (typeof value === 'string') {
        cell.value = value;
        cell.alignment = { horizontal: 'right' };
      }
      if (typeof value !== 'number') return;
      const percent = /^(pct|share)_/.test(from.column);
      cell.value = percent ? value : shownAmount(value, measureOf(from.column, measure));
      cell.numFmt = percent ? PERCENT : WHOLE;
    });
    if (kind !== 'total' && kind !== 'heading') return;
    for (let column = 1; column <= columns.length + 1; column += 1) {
      row.getCell(column).font = { bold: true };
      if (kind === 'total') row.getCell(column).fill = fill(TOTAL);
    }
  });
  // eslint-disable-next-line app/no-figures -- a row number
  return start + 1 + rows.length;
}

/** Excel allows 31 characters, and not all of them. */
function sheetName(workbook: Workbook, title: string): string {
  const name = title
    .replace(/[:\\/?*[\]]/g, '')
    .slice(0, 31)
    .trim();
  return workbook.getWorksheet(name)
    ? `${name.slice(0, 27)} (${String(workbook.worksheets.length)})`
    : name;
}

async function writeBlock(
  workbook: Workbook,
  block: ReportBlock,
  measure: Measure,
  sentences: string[],
  source: string,
) {
  const sheet = workbook.addWorksheet(sheetName(workbook, block.title), {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
  });
  let next = 1;
  for (const [index, table] of block.tables.entries()) {
    if (index > 0) next += 1;
    next = writeTable(sheet, next, table, block.rows, measure);
  }
  const width = Math.max(...block.tables.map(({ columns }) => columns.length)) + 1;
  sheet.getColumn(1).width = 30;
  for (let column = 2; column <= width; column += 1) sheet.getColumn(column).width = 14;

  if (sentences.length) {
    next += 1;
    sheet.getCell(next, 1).value = 'Key findings';
    sheet.getCell(next, 1).font = { bold: true };
    sentences.forEach((text, index) => {
      // eslint-disable-next-line app/no-figures -- a row number
      sheet.getCell(next + 1 + index, 1).value = text;
    });
  }
  if (block.chart) {
    const { title, spec } = block.chart;
    const canvas = await chartImage(title, spec, source);
    const image = workbook.addImage({ base64: canvas.toDataURL('image/png'), extension: 'png' });
    // From one corner to the other: ExcelJS writes an invalid attribute when given a size instead.
    const left = width + 1;
    sheet.addImage(image, {
      tl: { col: left, row: 1 },
      // eslint-disable-next-line app/no-figures -- places the picture
      br: { col: left + WIDTH / CELL.width, row: 1 + heightOf(spec) / CELL.height },
      editAs: 'oneCell',
    } as never);
  }
}

const DATA: {
  header: string;
  key: keyof ExplorerRow | 'description';
  width: number;
  numFmt?: string;
}[] = [
  { header: 'period', key: 'period', width: 10 },
  { header: 'reporter', key: 'reporter', width: 12 },
  { header: 'partner', key: 'partner', width: 9 },
  { header: 'partner_name', key: 'partner_name', width: 24 },
  { header: 'product_cn8', key: 'product', width: 13 },
  { header: 'description', key: 'description', width: 50 },
  { header: 'hs4', key: 'hs4', width: 8 },
  { header: 'division', key: 'division', width: 16 },
  { header: 'flow', key: 'flow', width: 9 },
  { header: 'value_eur', key: 'value_eur', width: 14, numFmt: WHOLE },
  { header: 'qty_tonnes', key: 'qty_tonnes', width: 13, numFmt: '#,##0.000' },
  { header: 'flags', key: 'flags', width: 16 },
];

/** Reports and older files have no descriptions. A heading isn't a CN8 code. */
const dataColumns = (rows: ExplorerRow[], descriptions: boolean) =>
  DATA.filter(({ key }) => descriptions || key !== 'description').map((column) =>
    column.key === 'product' && rows.some(({ product }) => product.length < 8)
      ? { ...column, header: 'product' }
      : column,
  );
const describedRow = (row: ExplorerRow) => ({
  ...row,
  description: productText(row.product) ?? '',
  flow: flowText(row.flow),
});

export const flowText = (flow: string) => (flow === '1' ? 'import' : 'export');

function writeData(workbook: Workbook, rows: ExplorerRow[], descriptions: boolean) {
  const columns = dataColumns(rows, descriptions);
  const sheet = workbook.addWorksheet('data', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
  });
  sheet.columns = columns.map(({ header, key, width, numFmt }) => ({
    header,
    key,
    width,
    ...(numFmt && { style: { numFmt } }),
  }));
  for (const row of rows) sheet.addRow(describedRow(row));
  styleHeader(sheet, 1, columns.length);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

function writeMetadata(workbook: Workbook, lines: [string, string][]) {
  const sheet = workbook.addWorksheet('metadata');
  sheet.columns = [
    { header: 'About this file', key: 'name', width: 28 },
    { header: '', key: 'value', width: 110 },
  ];
  sheet.addRows(lines);
  styleHeader(sheet, 1, 2);
  sheet.getColumn(2).alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
  sheet.getColumn(1).alignment = { vertical: 'top' };
}

interface Contents {
  blocks?: { block: ReportBlock; sentences: string[] }[];
  measure?: Measure;
  /** Undefined when there are too many. */
  rows: ExplorerRow[] | undefined;
  descriptions?: boolean;
  metadata: [string, string][];
  source: string;
}

export async function workbookOf(contents: Contents): Promise<Blob> {
  const {
    blocks = [],
    measure = 'qty_tonnes',
    rows,
    metadata,
    source,
    descriptions = false,
  } = contents;
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  for (const { block, sentences } of blocks)
    await writeBlock(workbook, block, measure, sentences, source);
  if (rows) writeData(workbook, rows, descriptions);
  writeMetadata(workbook, metadata);
  return new Blob([await workbook.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

interface DataColumn {
  key: string;
  width: number;
  numFmt?: string;
}
type DataRow = Record<string, string | number | null>;

/** A file with only data, and where it comes from. */
export async function dataWorkbook(
  columns: DataColumn[],
  rows: DataRow[],
  metadata: [string, string][],
): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('data', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(({ key, width, numFmt }) => ({
    header: key,
    key,
    width,
    style: numFmt ? { numFmt } : {},
  }));
  sheet.addRows(rows);
  styleHeader(sheet, 1, columns.length);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  writeMetadata(workbook, metadata);
  return new Blob([await workbook.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/** Excel needs the first character to read accents. */
export function csvText(columns: string[], rows: DataRow[]): Blob {
  const text = (value: string | number | null | undefined) =>
    typeof value === 'string' && /[",\n]/.test(value)
      ? `"${value.replaceAll('"', '""')}"`
      : String(value ?? '');
  const lines = rows.map((row) => columns.map((key) => text(row[key])).join());
  return new Blob(['\uFEFF', [columns.join(), ...lines, ''].join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
}

/** The same columns as the sheet `data`. Excel needs the first character to read accents. */
export function csvOf(rows: ExplorerRow[], descriptions = false): Blob {
  const columns = dataColumns(rows, descriptions);
  const text = (value: string | number | null) =>
    typeof value === 'string' && /[",\n]/.test(value)
      ? `"${value.replaceAll('"', '""')}"`
      : String(value ?? '');
  const lines = rows.map((row) => {
    const described = describedRow(row);
    return columns.map(({ key }) => text(described[key])).join();
  });
  return new Blob(
    ['\uFEFF', [columns.map(({ header }) => header).join(), ...lines, ''].join('\r\n')],
    {
      type: 'text/csv;charset=utf-8',
    },
  );
}
