import { Star } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Cell } from '../analysis/findings';
import { cx } from '../ui/cx';

export interface TableColumn {
  id: string;
  header: string;
  /** The column that sorts the rows. */
  main?: boolean;
  /** Starts a separate group of columns. */
  gap?: boolean;
}

export interface TableRow {
  id: string;
  name: string;
  /** The division that the row is about. */
  link?: string;
  kind?: 'rest' | 'total' | 'heading';
  watched?: boolean;
  /** One per column: the displayed text, and the cell of the report's rows that it comes from. */
  cells: { text: string; from: Cell }[];
}

interface Props {
  caption: string;
  nameHeader: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Cells that a finding quotes. */
  marked?: Cell[];
  /** Makes the name of a row with `link` open something. */
  linkTo?: (division: string, name: ReactNode) => ReactNode;
}

/** A block of a report, laid out like the sheets it replaces. */
export function ReportTable({ caption, nameHeader, columns, rows, marked = [], linkTo }: Props) {
  const isMarked = (from: Cell) =>
    marked.some((cell) => cell.row === from.row && cell.column === from.column);
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      className={cx(
        'overflow-auto rounded-md border border-line bg-surface',
        rows.length > 20 && 'max-h-[34rem]',
      )}
    >
      <table className="w-full border-separate border-spacing-0">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky top-0 left-0 z-20 border-b border-control bg-head px-3 py-2 text-left align-bottom font-semibold"
            >
              {nameHeader}
            </th>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                aria-sort={column.main ? 'descending' : undefined}
                className={cx(
                  'sticky top-0 z-10 border-b border-control max-w-32 bg-head px-3 py-2 text-right align-bottom font-semibold text-balance',
                  column.gap && 'border-l border-l-control',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) =>
            row.kind === 'heading' ? (
              <tr key={row.id}>
                <th
                  scope="colgroup"
                  colSpan={columns.length + 1}
                  className="border-b border-line bg-page px-3 py-1.5 text-left font-semibold"
                >
                  {row.name}
                </th>
              </tr>
            ) : (
              <tr key={row.id} className="group">
                <th
                  scope="row"
                  className={cx(
                    'sticky left-0 z-10 border-b border-line px-3 py-1.5 text-left',
                    // The description of a product.
                    row.name.length > 45 ? 'max-w-96 min-w-72' : 'whitespace-nowrap',
                    row.kind === 'total'
                      ? 'bg-head font-semibold'
                      : 'bg-surface font-normal group-hover:bg-page',
                    row.kind === 'rest' && 'text-muted',
                  )}
                >
                  {row.link && linkTo ? linkTo(row.link, row.name) : row.name}
                  {row.watched && (
                    <>
                      <Star className="ml-1.5 inline size-3 fill-current text-warn" aria-hidden />
                      <span className="sr-only">, on the watch list</span>
                    </>
                  )}
                </th>
                {row.cells.map((cell, index) => (
                  <td
                    key={columns[index]?.id}
                    data-cell={`${String(cell.from.row)}:${cell.from.column}`}
                    className={cx(
                      // Not behind the header when the page scrolls to it.
                      'scroll-mt-20 border-b border-line px-3 py-1.5 text-right whitespace-nowrap',
                      row.kind === 'total' ? 'bg-head font-semibold' : 'group-hover:bg-page',
                      row.kind === 'rest' && 'text-muted',
                      columns[index]?.main && 'font-medium',
                      columns[index]?.gap && 'border-l border-l-control',
                      isMarked(cell.from) &&
                        'bg-mark! outline-2 -outline-offset-2 outline-mark-line',
                    )}
                  >
                    {cell.text}
                  </td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
