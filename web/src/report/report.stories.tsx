import { useState } from 'react';
import type { Row } from '../analysis/queries';
import { summaryBlock } from './build';
import { Chart as BaseChart } from './Chart';
import type { ChartSpec } from './charts';
import { Findings as BaseFindings } from './Findings';
import { ReportTable as BaseTable } from './ReportTable';

export default { title: 'Reports' };

// Made-up figures.
const row = (kind: string, name: string, size: number): Row => ({
  kind,
  name,
  y2: size * 900,
  y1: size * 1000,
  y: size * 1100,
  ytd_prior: size * 800,
  ytd_current: size * 760,
  pct_year: 0.1,
  pct_ytd: -0.05,
});
const rows = [
  row('partner', 'Country A', 9),
  row('partner', 'Country B', 5),
  row('rest', 'Rest of world', 3),
  row('total', 'Total', 17),
];
const block = summaryBlock(
  rows,
  { latest: '2026-09', measure: 'qty_tonnes', flow: 'import' },
  { id: 'example', title: 'Example', partners: 'extra_eu' },
);

export const ReportTable = () => (
  <>
    <h1 className="text-lg">Report table</h1>
    {block.tables.map((table) => (
      <BaseTable key={table.caption} {...table} marked={block.findings[0]?.cells} />
    ))}
  </>
);

export const Findings = () => {
  const [shown, setShown] = useState<number | undefined>(0);
  return (
    <>
      <h1 className="text-lg">Findings</h1>
      <h2 className="sr-only">Example</h2>
      <div className="w-72">
        <BaseFindings
          findings={block.findings}
          edited={{
            1: { own: 'A sentence that was edited.', about: block.findings[1]?.text ?? '' },
            2: { own: 'A sentence about earlier figures.', about: '' },
          }}
          onEdit={() => undefined}
          shown={shown}
          onShow={setShown}
        />
      </div>
    </>
  );
};

const months = ['Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026'];
const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter) => `Country ${letter}`);
const charts: Record<string, ChartSpec> = {
  Lines: {
    type: 'lines',
    measure: 'qty_tonnes',
    categories: months,
    series: names.map((name, n) => ({ name, values: months.map((_, m) => 90 - n * 9 + m * 4) })),
  },
  'Columns with an average': {
    type: 'average',
    measure: 'qty_tonnes',
    categories: months,
    monthly: { name: 'Tonnes', values: [40, 55, 30, 60] },
    average: { name: '12-month average', values: [45, 46, 44, 47] },
  },
  Shares: {
    type: 'shares',
    categories: ['2025', 'Jan–Sep 2026'],
    series: names.map((name) => ({ name, values: [0.13, 0.12] })),
    rest: { name: 'All others', values: [0.09, 0.16] },
  },
  Bars: {
    type: 'bars',
    measure: 'qty_tonnes',
    categories: names,
    values: [90, 70, 50, 40, 30, 20, 10],
  },
};

export const Charts = () => (
  <>
    <h1 className="text-lg">Charts</h1>
    {block.chart && <BaseChart title="Clustered columns" spec={block.chart.spec} />}
    {Object.entries(charts).map(([title, spec]) => (
      <BaseChart key={title} title={title} spec={spec} />
    ))}
  </>
);
