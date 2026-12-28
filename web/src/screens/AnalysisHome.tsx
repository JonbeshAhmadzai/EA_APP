import { Link } from '@tanstack/react-router';
import { reports } from '../prototype/reports';
import { Page } from './Page';
import { ReportIcon } from './ReportIcon';

const HAS: Record<string, string> = {
  A: 'Ten product groups, each with its top 10 partners and a chart',
  B: 'Every month since January 2022, with a line per partner',
  C: 'Tonnes, value and optionally €/t per month',
  D: 'A block per CN8 code, with shares and your watch list',
  E: 'The top 10 member states, for example for Turkish extrusions',
  F: 'Both side by side, and their totals',
  G: 'All 14 divisions for one country',
};

export function AnalysisHome() {
  return (
    <Page title="Analysis" intro="Ready-made reports. Each one exports to Excel, with its charts.">
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((report) => (
          <li key={report.id}>
            <Link
              to="/analysis/$report"
              params={{ report: report.id }}
              className="flex h-full flex-col rounded-md border border-line bg-surface p-4 hover:border-accent"
            >
              <span className="flex items-center gap-3">
                <ReportIcon letter={report.letter} large />
                <span className="text-lg leading-tight font-semibold">{report.title}</span>
              </span>
              <span className="mt-3">{report.question}</span>
              <span className="mt-3 border-t border-line pt-2 text-sm text-muted">
                {HAS[report.letter]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
