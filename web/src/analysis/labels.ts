export type PeriodColumn =
  | 'y2'
  | 'y1'
  | 'y'
  | 'ytd_prior'
  | 'ytd_current'
  | 'pct_year'
  | 'pct_ytd'
  | 'share_y'
  | 'share_ytd';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "2026-09" or "2026-09-01" as year and month name. */
function parts(month: string) {
  const [year = '', number = ''] = month.split('-');
  return { year: Number(year), number: Number(number), name: MONTHS[Number(number) - 1] ?? '' };
}

export function monthLabel(month: string): string {
  const { year, name } = parts(month);
  return `${name} ${String(year)}`;
}

/** January to the latest month: "Jan", "H1", or for example "Jan–Sep". */
export function ytdName(latest: string): string {
  const { number, name } = parts(latest);
  if (number === 1) return 'Jan';
  return number === 6 ? 'H1' : `Jan–${name}`;
}

/** The column headers. Python's `labels` gives the same. */
export function labels(latest: string): Record<PeriodColumn, string> {
  const { year } = parts(latest);
  const [y2, y1, y, current] = [year - 3, year - 2, year - 1, year].map(String) as [
    string,
    string,
    string,
    string,
  ];
  const ytd = ytdName(latest);
  return {
    y2,
    y1,
    y,
    ytd_prior: `${ytd} ${y}`,
    ytd_current: `${ytd} ${current}`,
    pct_year: `${y} vs ${y1} %`,
    pct_ytd: `${ytd} ${current} vs ${y} %`,
    share_y: `Share ${y} %`,
    share_ytd: `Share ${ytd} ${current} %`,
  };
}
