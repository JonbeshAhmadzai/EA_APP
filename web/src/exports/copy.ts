/** The query behind figures, as SQL that also runs outside the app. */
import { bind, sqlOf, type Value } from '../analysis/queries';
import { BASE_URL, Problem } from '../data/base';
import { manifest } from '../data/codes';
import { baseSql, filesFor } from '../data/engine';
import type { Step } from '../reports/load';

const literal = (value: Value) =>
  typeof value === 'string' ? `'${value.replaceAll("'", "''")}'` : String(value);

/** `hasPulls` says whether the figures include the person's own pulls, which are only in this browser. */
export function copyText(title: string, steps: Step[], hasPulls: boolean): string {
  const [first] = steps;
  if (!first) return '';
  const files = [
    ...new Set(steps.flatMap(({ need }) => filesFor(manifest.facts, { ...need, pull: undefined }))),
  ];
  if (!files.length) {
    throw new Problem(
      'There is nothing to copy',
      'These figures all come from your own extracts, which are only in your browser.',
    );
  }
  const tables = Object.entries(manifest.dimensions).map(
    ([name, { path }]) =>
      `CREATE OR REPLACE TEMP VIEW ${name} AS FROM read_parquet('${BASE_URL}/${path}');`,
  );
  return [
    `-- ${title}`,
    `-- Source: Eurostat Comext DS-045409, data as of ${manifest.data_as_of}. Runs in DuckDB.`,
    ...(hasPulls
      ? ['-- Figures that you extracted yourself are only in your browser, so they are left out.']
      : []),
    ...tables,
    `${baseSql(files.map(({ path }) => `${BASE_URL}/${path}`))};`,
    ...steps.map(({ id, view, parameters }) => {
      const { text, values } = bind(sqlOf(view), parameters);
      return `\n-- ${id}\n${text
        .replace(/\$(\d+)/g, (_, number: string) => literal(values[Number(number) - 1] ?? null))
        .trim()};`;
    }),
    '',
  ].join('\n');
}
