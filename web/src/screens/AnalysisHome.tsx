import { useRight } from '../accounts/account';
import type { Letter } from '../reports/reports';
import { FileDrop } from './FileDrop';
import { Page } from './Page';
import { SectionIcon } from './SectionIcon';
import { ReportCards } from './ReportCards';

const HAS: Record<Letter, string> = {
  A: 'Ten product groups, each with its top 10 partners and a chart',
  B: 'Every month since January 2022 or earlier, with a line per partner',
  C: 'Tonnes, value and optionally €/t per month',
  D: 'A block per CN8 code, with shares and your watch list',
  E: 'The top 10 member states, for example for Turkish extrusions',
  F: 'Both side by side, and their totals',
  G: 'All 14 divisions for one country',
};

export function AnalysisHome() {
  const works = useRight('work');
  return (
    <Page
      icon={<SectionIcon to="/analysis" />}
      title="Analysis"
      intro={
        works
          ? 'Plug in a file and choose what you want to know, or open a ready-made report.'
          : 'Open a ready-made report.'
      }
    >
      <div className="space-y-8">
        {works && (
          <section aria-labelledby="own">
            <h2 id="own" className="mb-3 text-lg">
              Your own file
            </h2>
            <FileDrop />
          </section>
        )}
        <section aria-labelledby="ready">
          <h2 id="ready" className="mb-1 text-lg">
            Ready-made reports
          </h2>
          <p className="mb-3 text-muted">
            From the figures that are already in the app.
            {works && ' Each one exports to Excel, with its charts.'}
          </p>
          <ReportCards details={HAS} />
        </section>
      </div>
    </Page>
  );
}
