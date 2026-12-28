/* eslint-disable app/no-figures -- counts cells and requests; sql/app/pull_to_facts.sql converts the figures */
/** Extracts figures directly from Eurostat, and saves them as a pull (docs/DATA_CONTRACT.md, sections 2, 5 and 8). */
import toFacts from '../../../sql/app/pull_to_facts.sql?raw';
import { FLOWS, monthsOf } from '../reports/load';
import { AREAS, describe, type Query } from '../reports/query';
import { Problem } from './base';
import { detailedCodes, manifest } from './codes';
import { register, select, task } from './engine';
import { savePull } from './workspace';

const API = 'https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/';
const HEADER =
  'DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE';
const INDICATORS = ['VALUE_IN_EUROS', 'QUANTITY_IN_100KG'];
/** Eurostat answers directly up to this size. It counts "all partners" as 278. */
const MOST_CELLS = 500_000;
const ALL_PARTNERS = 278;
/** Keeps addresses at a length that every server takes. */
const MOST_CODES = 100;
const MOST_REQUESTS = 60;
const AT_ONCE = 2;
const ATTEMPTS = 3;

const parts = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );

/** The partners to ask for. A trade area needs all of them. */
const partnersOf = ({ partners }: Query) =>
  partners.some((partner) => partner in AREAS) ? [] : partners;

/** The addresses that together answer a query, each small enough for a direct answer. */
export function requestsFor(query: Query): string[] {
  const codes = detailedCodes(query.products);
  const partners = partnersOf(query);
  const months = monthsOf(query.from, query.to);
  const cells = INDICATORS.length * (partners.length || ALL_PARTNERS);
  const perRequest = Math.min(codes.length, MOST_CODES);
  const monthsAtOnce = Math.max(1, Math.floor(MOST_CELLS / (cells * perRequest)));
  return parts(codes, perRequest).flatMap((some) =>
    parts(months, monthsAtOnce).map((period) => {
      const key = [
        'M',
        query.reporter,
        partners.join('+'),
        some.join('+'),
        FLOWS[query.flow],
        INDICATORS.join('+'),
      ].join('.');
      const [first = ''] = period;
      return `${API}${key}?format=SDMX-CSV&startPeriod=${first}&endPeriod=${period.at(-1) ?? ''}`;
    }),
  );
}

export const tooLarge = (query: Query) => requestsFor(query).length > MOST_REQUESTS;

const wait = (milliseconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });

const BUSY = new Problem(
  'Eurostat didn’t answer',
  'It may be busy or under maintenance. Try again in a few minutes. Everything else in the app still works.',
);

async function ask(url: string, signal: AbortSignal): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    // Longer after every attempt, and not at the same moment as everyone else.
    if (attempt > 1) await wait(2 ** attempt * 1000 * (0.5 + Math.random()), signal);
    let response: Response;
    let body: string;
    try {
      response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
      });
      body = await response.text();
    } catch (error) {
      signal.throwIfAborted();
      console.warn('No answer from Eurostat', error);
      if (attempt === ATTEMPTS) throw BUSY;
      continue;
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt === ATTEMPTS) throw BUSY;
      continue;
    }
    if (!response.ok) {
      const reason = /<(?:\w+:)?(?:faultstring|Text)[^>]*>([^<]+)/i.exec(body)?.[1];
      throw new Problem(
        'Eurostat refused this query',
        `${reason ?? `Error ${String(response.status)}`}. Try fewer products or other months.`,
      );
    }
    const text = body.replace(/^\uFEFF/, '');
    if (text.trimStart().startsWith('<')) {
      throw new Problem(
        'Eurostat put this query in a queue',
        'It is too large for a direct answer. Try fewer products or a shorter period.',
      );
    }
    if (text.split(/\r?\n/, 1)[0] !== HEADER) {
      throw new Problem(
        'Eurostat answered in an unknown format',
        'Nothing was saved. The app may need an update.',
      );
    }
    return text;
  }
}

/** Asks Eurostat for a query, and saves the answer. Returns the number of the pull. */
export async function extract(
  query: Query,
  signal: AbortSignal,
  onProgress: (done: number, all: number) => void,
): Promise<number> {
  const urls = requestsFor(query);
  const answers: string[] = [];
  let started = 0;
  let done = 0;
  onProgress(0, urls.length);
  // When one request fails, the others stop too.
  const stop = new AbortController();
  const either = AbortSignal.any([signal, stop.signal]);
  const worker = async () => {
    while (started < urls.length) {
      const index = started;
      started += 1;
      answers[index] = await ask(urls[index] ?? '', either);
      done += 1;
      onProgress(done, urls.length);
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } catch (error) {
    stop.abort();
    throw error;
  }

  const file = `answer-${String(Date.now())}.csv`;
  const rows = answers.flatMap((answer) => answer.trimEnd().split(/\r?\n/).slice(1));
  await register(Object.values(manifest.dimensions));
  await task(({ db }) => db.registerFileText(file, [HEADER, ...rows, ''].join('\n')));
  try {
    return await savePull(
      {
        name: describe(query),
        query,
        reporter: query.reporter,
        flow: FLOWS[query.flow],
        products: detailedCodes(query.products),
        partners: partnersOf(query),
        first: query.from,
        last: query.to,
      },
      async (connection, id) => {
        await connection.query(
          `CREATE OR REPLACE TEMP TABLE observations AS
           FROM read_csv('${file}', header = true, delim = ',', all_varchar = true)`,
        );
        const { products, geo } = manifest.dimensions;
        for (const [table, { path }] of Object.entries({ products, geo }))
          await connection.query(
            `CREATE OR REPLACE TEMP VIEW ${table} AS FROM read_parquet('${path}')`,
          );
        const unknown = await select(
          connection,
          'SELECT DISTINCT partner FROM observations WHERE partner NOT IN (SELECT code FROM geo)',
        );
        if (unknown.length) {
          throw new Problem(
            'Eurostat uses a country code that the app doesn’t know',
            `The code is ${unknown.map(({ partner }) => String(partner)).join(', ')}. Nothing was saved.`,
          );
        }
        await connection.query(`INSERT INTO pulled_facts BY NAME
          SELECT ${String(id)} AS pull_id, * FROM (${toFacts.replace(/--.*$/gm, '')})`);
        await connection.query('DROP TABLE observations');
      },
    );
  } finally {
    await task(({ db }) => db.dropFile(file));
  }
}
