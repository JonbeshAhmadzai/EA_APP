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
const LOOKS: Record<Letter, { icon: typeof Flag; fill: string }> = {
  A: {
    icon: ChartColumn,
    fill: 'bg-brand-lavender text-on-nav',
  },
  B: { icon: ChartLine, fill: 'bg-brand-blue text-brand-navy' },
  C: { icon: Crosshair, fill: 'bg-brand-fuchsia text-on-nav' },
  D: { icon: ChartPie, fill: 'bg-brand-yellow text-brand-navy' },
  E: { icon: MapPin, fill: 'bg-brand-green text-brand-navy' },
  F: { icon: ArrowLeftRight, fill: 'bg-brand-purple text-on-nav' },
  G: { icon: Flag, fill: 'bg-brand-grey text-brand-navy' },
};

interface Props {
  /** Without a letter: Data explorer. */
  letter?: Letter;
  /** The coloured side of a card, instead of a square. */
  side?: boolean;
  small?: boolean;
}

export function ReportIcon({ letter, side, small }: Props) {
  const { icon: Icon, fill } = letter
    ? LOOKS[letter]
    : { icon: Table2, fill: 'bg-nav text-on-nav' };
  return (
    <span
      aria-hidden
      className={cx(
        'grid shrink-0 place-items-center',
        small ? 'size-7 rounded-md [&_svg]:size-4' : '[&_svg]:size-5',
        side && 'w-12 self-stretch',
        !side && !small && 'size-10 rounded-lg',
        fill,
      )}
    >
      <Icon />
    </span>
  );
}
