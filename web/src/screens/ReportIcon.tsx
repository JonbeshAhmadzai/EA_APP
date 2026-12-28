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
import type { reports } from '../prototype/reports';
import { cx } from '../ui/cx';

type Letter = (typeof reports)[number]['letter'];

/** Every report has one colour, wherever it is listed. */
const LOOKS: Record<Letter, { icon: typeof Flag; look: string }> = {
  A: { icon: ChartColumn, look: 'bg-brand-lavender text-on-nav' },
  B: { icon: ChartLine, look: 'bg-brand-blue text-brand-navy' },
  C: { icon: Crosshair, look: 'bg-brand-fuchsia text-on-nav' },
  D: { icon: ChartPie, look: 'bg-brand-yellow text-brand-navy' },
  E: { icon: MapPin, look: 'bg-brand-green text-brand-navy' },
  F: { icon: ArrowLeftRight, look: 'bg-brand-purple text-on-nav' },
  G: { icon: Flag, look: 'bg-brand-grey text-brand-navy' },
};

/** Without a letter: Data explorer. */
export function ReportIcon({ letter, large }: { letter?: Letter; large?: boolean }) {
  const { icon: Icon, look } = letter
    ? LOOKS[letter]
    : { icon: Table2, look: 'bg-sunken text-ink' };
  return (
    <span
      aria-hidden
      className={cx(
        'grid shrink-0 place-items-center rounded-md',
        large ? 'size-10 [&_svg]:size-5' : 'size-7 [&_svg]:size-4',
        look,
      )}
    >
      <Icon />
    </span>
  );
}
