import { useEffect, useState } from 'react';
import { checkComext, checkExcel, checkParquet, checkWorkspace } from './checks';
import { openWorkspace } from './database';

type Id = 'workspace' | 'parquet' | 'comext' | 'excel';
interface Result {
  status: 'running' | 'pass' | 'fail';
  detail: string;
}

const LABELS: Record<Id, string> = {
  workspace: 'Save data in this browser',
  parquet: 'Read part of a large data file',
  comext: 'Contact Eurostat directly',
  excel: 'Build a styled Excel file with a chart',
};
const IDS = Object.keys(LABELS) as Id[];
const RUNNING: Result = { status: 'running', detail: 'Running…' };

type Report = (id: Id, result: Result) => void;

async function run(id: Id, report: Report, check: () => Promise<string>) {
  try {
    report(id, { status: 'pass', detail: await check() });
  } catch (error) {
    report(id, { status: 'fail', detail: error instanceof Error ? error.message : String(error) });
  }
}

let started = false;

function runAll(report: Report, onFile: (url: string) => void) {
  // The workspace file allows one connection, so React's double mount must not open it twice.
  if (started) return;
  started = true;
  const db = openWorkspace();
  void run('workspace', report, async () => checkWorkspace(await db)).then(() =>
    run('parquet', report, async () => checkParquet(await db)),
  );
  void run('comext', report, checkComext);
  void run('excel', report, async () => {
    const { detail, file } = await checkExcel();
    onFile(URL.createObjectURL(file));
    return detail;
  });
}

export function FeasibilityPage() {
  const [results, setResults] = useState<Partial<Record<Id, Result>>>({});
  const [fileUrl, setFileUrl] = useState<string>();

  useEffect(() => {
    runAll((id, result) => {
      setResults((current) => ({ ...current, [id]: result }));
    }, setFileUrl);
  }, []);

  return (
    <section aria-labelledby="checks">
      <h2 id="checks">Browser checks</h2>
      <p>
        Every line should say PASS. Then reload the page: the count of earlier visits should go up
        by one.
      </p>
      <ul>
        {IDS.map((id) => {
          const { status, detail } = results[id] ?? RUNNING;
          return (
            <li key={id} data-testid={id} data-status={status}>
              <strong>{status.toUpperCase()}</strong> {LABELS[id]}: {detail}
            </li>
          );
        })}
      </ul>
      {fileUrl && (
        <p>
          <a href={fileUrl} download="feasibility-sample.xlsx">
            Download the sample Excel file
          </a>
        </p>
      )}
      <p>Browser: {navigator.userAgent}</p>
    </section>
  );
}
