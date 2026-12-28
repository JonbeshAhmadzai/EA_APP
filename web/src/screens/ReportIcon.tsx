import {
  ArrowLeftRight,
  ChartColumn,
  ChartLine,
  ChartPie,
  Crosshair,
  Flag,
  MapPin,
  Table2,
} from 'lucide-react';
import type { Letter } from '../prototype/reports';
import { cx } from '../ui/cx';

/** Every report has one colour, wherever it is listed. */
const LOOKS: Record<Letter, { icon: typeof Flag; fill: string; edge: string }> = {
  A: {
    icon: ChartColumn,
    fill: 'bg-brand-lavender text-on-nav',
    edge: 'border-t-brand-lavender',
  },
  B: { icon: ChartLine, fill: 'bg-brand-blue text-brand-navy', edge: 'border-t-brand-blue' },
  C: { icon: Crosshair, fill: 'bg-brand-fuchsia text-on-nav', edge: 'border-t-brand-fuchsia' },
  D: { icon: ChartPie, fill: 'bg-brand-yellow text-brand-navy', edge: 'border-t-brand-yellow' },
  E: { icon: MapPin, fill: 'bg-brand-green text-brand-navy', edge: 'border-t-brand-green' },
  F: { icon: ArrowLeftRight, fill: 'bg-brand-purple text-on-nav', edge: 'border-t-brand-purple' },
  G: { icon: Flag, fill: 'bg-brand-grey text-brand-navy', edge: 'border-t-brand-grey' },
};

export const reportEdge = (letter: Letter) => LOOKS[letter].edge;

interface Props {
  /** Without a letter: Data explorer. */
  letter?: Letter;
  /** The coloured side of a card, instead of a square. */
  side?: boolean;
}

export function ReportIcon({ letter, side }: Props) {
  const { icon: Icon, fill } = letter
    ? LOOKS[letter]
    : { icon: Table2, fill: 'bg-nav text-on-nav' };
  return (
    <span
      aria-hidden
      className={cx(
        'grid shrink-0 place-items-center [&_svg]:size-5',
        side ? 'w-12 self-stretch' : 'size-10 rounded-md',
        fill,
      )}
    >
      <Icon />
    </span>
  );
}
