/** What the manifest says about the refreshes of the shared base. */
import { monthLabel } from '../analysis/labels';
import type { Refresh } from './base';

/** After this many days, a monthly refresh must have been missed. */
const LATE = 45;

/** The last refresh that brought the newest months. A backfill of an early year doesn't. */
export const lastRefresh = (history: Refresh[]) =>
  history.findLast(({ last, data_as_of }) => last === data_as_of);

export function isLate(history: Refresh[], now: number): boolean {
  const last = lastRefresh(history);
  // eslint-disable-next-line app/no-figures -- an age in days
  return !last || (now - Date.parse(last.at)) / 86_400_000 > LATE;
}

/** What a refresh changed in the months that the base already had. */
export function revisedText(history: Refresh[], index: number): string {
  const revised = history[index]?.revised ?? [];
  const [first, last] = [revised[0], revised.at(-1)];
  // The oldest entry has none before it, or that one is no longer in the list.
  if (!first || !last) return index === 0 ? '–' : 'No earlier figures changed';
  // eslint-disable-next-line app/no-figures -- a number of rows
  const rows = revised.reduce((sum, one) => sum + one.added + one.removed + one.changed, 0);
  const months =
    first === last
      ? monthLabel(first.month)
      : `${monthLabel(first.month)} to ${monthLabel(last.month)}`;
  return `${rows.toLocaleString('en-GB')} ${rows === 1 ? 'row' : 'rows'} changed, ${months}`;
}
