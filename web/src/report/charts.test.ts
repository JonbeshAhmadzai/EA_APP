import { expect, test } from 'vitest';
import type { Row } from '../analysis/queries';
import { sharePartners } from './charts';

const row = (
  name: string,
  share_y: number | null,
  share_ytd: number | null,
  kind = 'partner',
): Row => ({
  kind,
  name,
  share_y,
  share_ytd,
});
const names = (rows: Row[]) => sharePartners(rows).map((one) => one.name);

test('the share chart names the seven largest, in the order of the table', () => {
  const rows = [0.2, 0.15, 0.1, 0.09, 0.08, 0.07, 0.06, 0.05].map((share, n) =>
    row(`P${String(n)}`, share, n === 7 ? 0.3 : null),
  );
  // P7 is large in the current year, so P6 makes way.
  expect(names(rows)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P7']);
});

test('the share chart includes the watch list, and leaves out less than 1%, the rest and the total', () => {
  expect(
    names([
      row('A', 0.5, null),
      row('B', 0.009, 0.0099),
      row('Oman', null, 0.01, 'watch'),
      row('Rest of world', 0.4, 0.9, 'rest'),
      row('Total', 1, 1, 'total'),
    ]),
  ).toEqual(['A', 'Oman']);
});
