import type { Letter } from '../reports/reports';
import { Page } from './Page';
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
  return (
    <Page title="Analysis" intro="Ready-made reports. Each one exports to Excel, with its charts.">
      <ReportCards details={HAS} />
    </Page>
  );
}
