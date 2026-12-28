import type { ReactNode } from 'react';
import { monthLabel } from '../analysis/labels';
import { countLabel, dateLabel, manifest, sizeLabel, LATEST } from '../data/codes';
import { Badge, Notice } from '../ui/Status';
import { Table } from '../ui/Table';
import { Page } from './Page';

const CHAPTERS: Record<string, string> = {
  '26': 'Bauxite (2606)',
  '28': 'Alumina (281820)',
  '76': 'Aluminium and articles (76)',
  '87': 'Automotive parts (8708)',
};

const files = [...manifest.facts, ...Object.values(manifest.dimensions)];
const total = (list: { rows: number; bytes: number }[], key: 'rows' | 'bytes') =>
  // eslint-disable-next-line app/no-figures -- rows and bytes of files
  list.reduce((sum, file) => sum + file[key], 0);
const chapters = [...Map.groupBy(manifest.facts, ({ hs2 }) => hs2)].map(([hs2, list]) => ({
  hs2,
  files: list.length,
  rows: total(list, 'rows'),
  bytes: total(list, 'bytes'),
}));

export function DataStatus() {
  const facts: [string, ReactNode][] = [
    ['Months', `${monthLabel(manifest.data_from)} to ${monthLabel(manifest.data_as_of)}`],
    ['Extracted from Eurostat', dateLabel(manifest.eurostat_extracted_at)],
    ['Published in the app', dateLabel(manifest.built_at)],
    ['Rows', countLabel(total(manifest.facts, 'rows'))],
    ['Size', `${sizeLabel(total(files, 'bytes'))} in ${String(files.length)} files`],
  ];
  return (
    <Page title="Data status" intro="What is in the shared base, and how it was checked.">
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="base">
          <h2 id="base" className="mb-2 text-lg">
            Shared base
          </h2>
          <dl className="mb-4 divide-y divide-line rounded-md border border-line bg-surface">
            {facts.map(([name, value]) => (
              <div key={name} className="flex justify-between gap-4 px-4 py-2">
                <dt className="text-muted">{name}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {manifest.golden_check === 'pass' ? (
            <Notice tone="good" title="The check against known figures passed">
              Before every publication, figures from Eurostat’s separate bulk files are compared
              with the shared base. If one differs by more than 0.5%, nothing is published.
            </Notice>
          ) : (
            <Notice tone="warn" title="The check against known figures was not run">
              Compare important figures with Eurostat’s website before you use them.
            </Notice>
          )}
        </section>
        <section aria-labelledby="chapters">
          <h2 id="chapters" className="mb-2 text-lg">
            Contents
          </h2>
          <Table
            caption="Contents of the shared base"
            rows={chapters}
            rowKey={(chapter) => chapter.hs2}
            columns={[
              { header: 'Products', cell: ({ hs2 }) => CHAPTERS[hs2] },
              { header: 'Files', align: 'right', cell: ({ files }) => files },
              { header: 'Rows', align: 'right', cell: ({ rows }) => countLabel(rows) },
              { header: 'Size', align: 'right', cell: ({ bytes }) => sizeLabel(bytes) },
            ]}
          />
        </section>
        <section aria-labelledby="revisions" className="xl:col-span-2">
          <h2 id="revisions" className="mb-1 text-lg">
            Refreshes
          </h2>
          <p className="mb-2 text-muted">
            Eurostat corrects earlier months. This is the newest version.
          </p>
          <Table
            caption="Refreshes"
            rows={[
              { date: dateLabel(manifest.built_at), text: `Figures up to ${monthLabel(LATEST)}` },
            ]}
            rowKey={(refresh) => refresh.date}
            columns={[
              { header: 'Date', cell: ({ date }) => date },
              { header: 'Contents', cell: ({ text }) => text },
              {
                header: 'Check',
                cell: () =>
                  manifest.golden_check === 'pass' ? (
                    <Badge look="good">Passed</Badge>
                  ) : (
                    <Badge look="warn">Not run</Badge>
                  ),
              },
            ]}
          />
        </section>
      </div>
    </Page>
  );
}
