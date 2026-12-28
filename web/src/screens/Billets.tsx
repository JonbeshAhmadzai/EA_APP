const COLOURS = ['blue', 'fuchsia', 'yellow', 'green', 'purple', 'grey'];

interface Props {
  rows: number;
  className?: string;
}

/** Aluminium billets, stacked and seen from the end. Decoration: it shows no figures. */
export function Billets({ rows, className }: Props) {
  const step = Math.sqrt(3) * 10;
  const circles = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: row + 1 }, (_, place) => ({
      x: rows * 10 + (place - row / 2) * 20,
      y: 10 + row * step,
      colour: COLOURS[(row * 2 + place) % COLOURS.length] ?? 'grey',
    })),
  ).flat();
  return (
    <svg
      aria-hidden
      className={className}
      viewBox={`0 0 ${String(rows * 20)} ${String(20 + (rows - 1) * step)}`}
    >
      {circles.map(({ x, y, colour }) => (
        <circle
          key={`${String(x)}-${String(y)}`}
          cx={x}
          cy={y}
          r={9.2}
          fill={`var(--brand-${colour})`}
        />
      ))}
    </svg>
  );
}
