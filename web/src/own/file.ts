/**
 * Reads a file that a person plugs in: Excel or CSV. It stays in this browser, in memory only: it is not sent
 * anywhere, and it is gone when the app closes.
 */
import type { CellValue } from 'exceljs';
import { create } from 'zustand';
import lines from '../../../sql/own/lines.sql?raw';
import balance from '../../../sql/own/balance.sql?raw';
import concentration from '../../../sql/own/concentration.sql?raw';
import focus from '../../../sql/own/focus.sql?raw';
import pivot from '../../../sql/own/pivot.sql?raw';
import profileSql from '../../../sql/own/profile.sql?raw';
import read from '../../../sql/own/read.sql?raw';
import table from '../../../sql/own/table.sql?raw';
import { bind, type Row, type Value } from '../analysis/queries';
import { Problem } from '../data/base';
import { manifest } from '../data/codes';
import { register, select, task } from '../data/engine';
import { FIELDS, guess, isComplete, type Mapping } from './columns';
import { profileOf, type Profile } from './profile';

const QUERIES = { table, balance, pivot, concentration, focus };
export type QueryName = keyof typeof QUERIES;

const FILE = 'own-file.csv';
/** More would need too much memory. */
const MOST_BYTES = { xlsx: 60_000_000, csv: 300_000_000 };

export interface Opened {
  name: string;
  headers: string[];
  /** The first rows, to choose the columns by. */
  sample: Row[];
  mapping: Mapping;
  /** Other sheets of the workbook that look like data too. */
  otherSheets: string[];
  sheet: string;
  /** Figures such as "1.234" that can mean two things. The person has to say what the decimal sign is. */
  unclear?: string[] | undefined;
}

/** The file that is open. Only one at a time. */
export const useOwn = create<{
  opened?: Opened;
  /** What is in it, once its columns are known. */
  profile?: Profile;
  /** Another number for every file and every choice of columns. */
  version: number;
}>()(() => ({ version: 0 }));

/** The parameters of a query that it really uses. */
function usedIn(sql: string, parameters: Record<string, Value>) {
  const text = sql.replace(/--.*$/gm, '');
  return bind(
    text,
    Object.fromEntries(
      Object.entries(parameters).filter(([name]) => new RegExp(`\\$${name}\\b`).test(text)),
    ),
  );
}

const quoted = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** What a cell shows, as text. */
function cellText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  // The mark says that it was a number, not text. sql/own/read.sql knows it.
  if (typeof value === 'number') return `${String(value)}\u2060`;
  if (typeof value !== 'object') return String(value).replace(/\s*[\r\n]+\s*/g, ' ');
  if ('result' in value) return cellText(value.result);
  if ('richText' in value) return cellText(value.richText.map(({ text }) => text).join(''));
  if ('text' in value) return cellText(value.text);
  return '';
}

/** The sheet of an Excel file that has the data, as CSV. Titles above the table are skipped. */
async function sheetText(
  file: File,
): Promise<Pick<Opened, 'sheet' | 'otherSheets'> & { text: string }> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch (error) {
    console.warn('Not a readable Excel file', error);
    throw new Problem(
      'This Excel file can’t be read',
      'It may be damaged, protected with a password, or an old .xls file. In Excel, save it as .xlsx or CSV and try again.',
    );
  }
  let best:
    { score: number; from: number; sheet: (typeof workbook.worksheets)[number] } | undefined;
  const scores = new Map<string, number>();
  for (const sheet of workbook.worksheets) {
    for (let from = 1; from <= Math.min(sheet.rowCount, 20); from += 1) {
      const headers = (sheet.getRow(from).values as CellValue[]).slice(1).map(cellText);
      const score = Object.keys(guess(headers.filter(Boolean)).mapping.columns).length;
      scores.set(sheet.name, Math.max(score, scores.get(sheet.name) ?? 0));
      if (score > 0 && score > (best?.score ?? 0)) best = { score, from, sheet };
    }
  }
  if (!best) {
    throw new Problem(
      'No table was found in this file',
      'The first row of the table must have the names of the columns, such as period, partner, product and value.',
    );
  }
  const { from, sheet } = best;
  const result: string[] = [];
  let width = 0;
  sheet.eachRow((row, number) => {
    if (number < from) return;
    const values = Array.from({ length: Math.max(width, row.cellCount) }, (_, index) =>
      quoted(cellText(row.getCell(index + 1).value)),
    );
    if (number === from) width = values.length;
    result.push(values.slice(0, width).join());
  });
  const { score } = best;
  return {
    text: `${result.join('\n')}\n`,
    sheet: sheet.name,
    // The app's own files have a sheet "metadata", which doesn't score.
    otherSheets: [...scores].flatMap(([other, its]) =>
      other !== sheet.name && its >= Math.min(score, 4) ? [other] : [],
    ),
  };
}

/** Excel saves "CSV" in the old Windows alphabet, and "Unicode text" in UTF-16. */
async function csvText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  // A line for Excel only.
  return text.replace(/^sep=.\r?\n/i, '');
}

/**
 * Opens a file, and reads it when it is clear which column is which. `decimalSign` is for a file that the app
 * has just made itself. One that a person plugs in may have been saved again by Excel, with other signs.
 */
export async function openFile(file: File, decimalSign: Mapping['unclear'] = ''): Promise<void> {
  const isExcel = /\.xls[xm]$/i.test(file.name);
  if (!isExcel && !/\.(csv|tsv|txt)$/i.test(file.name)) {
    throw new Problem(
      'This kind of file can’t be opened',
      'Use an Excel file (.xlsx) or a CSV file. In Excel, use “Save as” to make one.',
    );
  }
  if (file.size > (isExcel ? MOST_BYTES.xlsx : MOST_BYTES.csv)) {
    throw new Problem(
      'This file is too large',
      isExcel ? 'Save it as CSV, which can be larger.' : 'Use fewer products or months.',
    );
  }
  const { text, sheet, otherSheets } = isExcel
    ? await sheetText(file)
    : { text: await csvText(file), sheet: '', otherSheets: [] };
  const { headers, sample } = await task(async ({ db, connection }) => {
    await db.dropFile(FILE).catch(() => undefined);
    await db.registerFileText(FILE, text);
    const delimiter = isExcel ? `, delim = ','` : '';
    try {
      // The last file is gone from now on, also when this one can't be read.
      useOwn.setState(({ version }) => ({
        opened: undefined,
        profile: undefined,
        version: version + 1,
      }));
      await connection.query(
        `CREATE OR REPLACE TEMP TABLE own_file AS
         FROM read_csv('${FILE}', header = true, all_varchar = true, null_padding = true,
           quote = '"', escape = '"'${delimiter})`,
      );
    } catch (error) {
      console.warn('The file could not be read', error);
      throw new Problem(
        'This file can’t be read as a table',
        'Check that every row has the same columns, and that the first row has their names.',
      );
    } finally {
      await db.dropFile(FILE);
    }
    const columns = await select(connection, 'DESCRIBE own_file');
    return {
      headers: columns.map(({ column_name: name }) => String(name)),
      sample: await select(connection, 'FROM own_file LIMIT 5'),
    };
  });
  const { mapping: guessed, sure } = guess(headers);
  const mapping = { ...guessed, unclear: decimalSign };
  useOwn.setState({ opened: { name: file.name, headers, sample, mapping, sheet, otherSheets } });
  if (sure) await readColumns(mapping);
}

const name = (column: string) => `"${column.replaceAll('"', '""')}"`;

/** Reads the rows of the open file, with these columns. */
export async function readColumns(mapping: Mapping): Promise<void> {
  if (!isComplete(mapping)) {
    throw new Problem(
      'Some columns are missing',
      'Choose the columns for the month, the partner, the product code, and the value or the quantity.',
    );
  }
  await register(Object.values(manifest.dimensions));
  const rows = await task(async ({ connection }) => {
    for (const [view, { path }] of Object.entries(manifest.dimensions))
      await connection.query(`CREATE OR REPLACE TEMP VIEW ${view} AS FROM read_parquet('${path}')`);
    const columns = FIELDS.map((field) => {
      const column = mapping.columns[field];
      return `${column === undefined ? 'NULL' : name(column)}::VARCHAR AS ${name(field)}`;
    });
    await connection.query(
      `CREATE OR REPLACE TEMP TABLE file_rows AS SELECT ${columns.join()} FROM own_file`,
    );
    for (const statement of read.split(/;\r?\n/)) {
      const { text, values } = usedIn(statement, {
        flow: mapping.flow,
        reporter: 'Not stated',
        unclear: mapping.unclear,
        value_factor: Number(mapping.valueUnit),
        quantity_factor: Number(mapping.quantityUnit),
      });
      if (!text.trim()) continue;
      if (values.length) await select(connection, text, values);
      else await connection.query(text);
    }
    return select(connection, profileSql.replace(/--.*$/gm, ''));
  });
  const profile = profileOf(rows);
  if (profile.leftOut.some(({ what }) => what === 'unclear number')) {
    // Not a guess: a mistake would be a factor of 1,000.
    useOwn.setState(({ opened }) => ({
      opened: opened && { ...opened, mapping, unclear: profile.unclear },
      profile: undefined,
    }));
    return;
  }
  if (!profile.levels.length || !profile.periods.length) {
    const [left] = profile.leftOut;
    throw new Problem(
      'No rows of this file could be used',
      left
        ? `The app could not read the ${left.what}, for example “${left.example}”. Check which column is which.`
        : 'It has no figures, or no complete month. Check which column is which.',
    );
  }
  useOwn.setState(({ opened, version }) => ({
    opened: opened && { ...opened, mapping },
    profile,
    version: version + 1,
  }));
}

/** Lets the person choose the columns again. */
export const chooseColumns = () => {
  useOwn.setState({ profile: undefined });
};
export const closeFile = () => {
  useOwn.setState({ opened: undefined, profile: undefined });
};

/** Runs one of the queries in sql/own on the open file. */
export const analyse = (query: QueryName, parameters: Record<string, Value>): Promise<Row[]> =>
  task(({ connection }) => {
    const { text, values } = usedIn(`${lines}\n${QUERIES[query]}`, parameters);
    return select(connection, text, values);
  });
