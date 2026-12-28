import type { ReactNode } from 'react';
import { cx } from './cx';

interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: 'right';
}

interface Props<T> {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
}

/** A simple list. Report figures use ReportTable, long results the grid. */
export function Table<T>({ caption, columns, rows, rowKey }: Props<T>) {
  return (
    <div
      className="overflow-x-auto rounded-md border border-line bg-surface"
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table className="w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            {columns.map((column) => (
              <th
                key={column.header}
                scope="col"
                className={cx(
                  'px-3 py-2 font-medium',
                  column.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-line last:border-0 hover:bg-page">
              {columns.map((column) => (
                <td
                  key={column.header}
                  className={cx(
                    'px-3 py-2 align-middle',
                    column.align === 'right' && 'text-right whitespace-nowrap',
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
