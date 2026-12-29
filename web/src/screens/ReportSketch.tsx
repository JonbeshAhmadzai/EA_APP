import type { ReactNode } from 'react';
import type { Letter } from '../reports/reports';

const REST = 'fill-line';

/** Bars that lie down, as wide as given. */
const lying = (widths: number[], fill: string) =>
  widths.map((width, index) => (
    <rect
      key={index}
      // eslint-disable-next-line app/no-figures -- pixels
      y={8 + index * 11}
      x="8"
      width={width}
      height="7"
      rx="1"
      className={index ? REST : fill}
    />
  ));

/** What each report looks like. Shapes only: they stand for no figures. */
const SKETCHES: Record<Letter, ReactNode> = {
  A: (
    <>
      <path className="fill-brand-lavender" d="M8 8h46v6H8zM8 23h34v6H8zM8 38h22v6H8z" />
      <path className={REST} d="M8 15h38v4H8zM8 30h38v4H8zM8 45h16v4H8z" />
      <path
        className={REST}
        d="M72 8h72v7H72zM72 19h72v3H72zM72 27h72v3H72zM72 35h72v3H72zM72 43h72v3H72z"
      />
    </>
  ),
  B: (
    <g fill="none" strokeWidth="3" strokeLinejoin="round">
      <path className="stroke-line" d="M8 46l20-6 20 3 20-9 20 5 20-7 20 4 16-6" />
      <path className="stroke-brand-blue" d="M8 34l20-12 20 7 20-15 20 9 20-11 20 6 16-9" />
    </g>
  ),
  C: (
    <>
      <path
        className={REST}
        d="M8 32h10v17H8zM24 26h10v23H24zM40 34h10v15H40zM56 22h10v27H56zM88 28h10v21H88zM104 24h10v25h-10zM120 31h10v18h-10z"
      />
      <path className="fill-brand-fuchsia" d="M72 8h10v41H72z" />
    </>
  ),
  D: (
    <>
      <path className="fill-brand-yellow" d="M8 10h62v14H8zM8 32h40v14H8z" />
      <path className="fill-brand-grey" d="M72 10h34v14H72zM50 32h46v14H50z" />
      <path className={REST} d="M108 10h36v14h-36zM98 32h46v14H98z" />
    </>
  ),
  E: <>{lying([136, 92, 64, 38], 'fill-brand-green')}</>,
  F: (
    <>
      <path className="fill-brand-purple" d="M20 8h20v41H20zM64 18h20v31H64zM108 12h20v37h-20z" />
      <path className={REST} d="M42 24h14v25H42zM86 14h14v35H86zM130 28h14v21h-14z" />
    </>
  ),
  G: (
    <>
      <path className="fill-brand-grey" d="M8 8h56v41H8z" />
      <path
        className={REST}
        d="M67 8h44v22H67zM67 33h26v16H67zM96 33h15v16H96zM114 8h30v12h-30zM114 23h30v26h-30z"
      />
    </>
  ),
};

/** Without a letter: Data explorer. */
export function ReportSketch({ letter }: { letter?: Letter }) {
  return (
    <svg viewBox="0 0 152 56" className="h-14 w-auto" aria-hidden>
      {letter ? (
        SKETCHES[letter]
      ) : (
        <>
          <path className="fill-accent" d="M8 8h136v8H8z" />
          <path
            className={REST}
            d="M8 19h42v8H8zM53 19h42v8H53zM98 19h46v8H98zM8 30h42v8H8zM53 30h42v8H53zM98 30h46v8H98zM8 41h42v8H8zM53 41h42v8H53zM98 41h46v8H98z"
          />
        </>
      )}
    </svg>
  );
}
