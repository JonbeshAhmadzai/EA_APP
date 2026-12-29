import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './cx';

const TONES = {
  info: { look: 'bg-accent-soft', icon: Info, ink: 'text-accent' },
  good: { look: 'bg-good-soft', icon: CircleCheck, ink: 'text-good' },
  warn: { look: 'bg-warn-soft', icon: TriangleAlert, ink: 'text-warn' },
  danger: { look: 'bg-danger-soft', icon: CircleAlert, ink: 'text-danger' },
};
export type Tone = keyof typeof TONES;

interface NoticeProps {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}

/** A message inside the page. Its icon and words carry the meaning, not only its colour. */
export function Notice({ tone = 'info', title, children, action }: NoticeProps) {
  const { look, icon: Icon, ink } = TONES[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cx('flex items-start gap-2.5 rounded-md px-3 py-2.5', look)}
    >
      <Icon className={cx('mt-0.5 size-4 shrink-0', ink)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

const BADGES = {
  neutral: 'bg-sunken text-ink',
  accent: 'bg-accent-soft text-accent',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
};

export function Badge({
  look = 'neutral',
  children,
}: {
  look?: keyof typeof BADGES;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        BADGES[look],
      )}
    >
      {children}
    </span>
  );
}

export type Source = 'base' | 'pull';
const SOURCES = {
  base: ['Shared base', 'neutral'],
  pull: ['My pull', 'accent'],
} as const;

/** Where figures come from, and when Eurostat gave them. */
export function SourceBadge({ source, extracted }: { source: Source; extracted: string }) {
  const [label, look] = SOURCES[source];
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted">
      <Badge look={look}>{label}</Badge>
      {source === 'base' ? 'Last extracted' : 'Extracted'} {extracted}
    </span>
  );
}

interface EmptyProps {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

/** Instead of an empty table: why it is empty, and what to do. */
export function Empty({ title, children, action }: EmptyProps) {
  return (
    <div className="rounded-lg border border-dashed border-control bg-surface px-6 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <div className="mx-auto mt-1 max-w-prose text-muted">{children}</div>
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Grey rows while figures load. */
export function Loading({ label, rows = 8 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="rounded-md border border-line bg-surface p-4">
      <p className="mb-3 text-muted">{label}</p>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-4 border-t border-line py-2.5">
          <div className="h-3 w-1/4 animate-pulse rounded-sm bg-sunken" />
          <div className="h-3 flex-1 animate-pulse rounded-sm bg-sunken" />
        </div>
      ))}
    </div>
  );
}

interface MeterProps {
  label: string;
  used: number;
  of: number;
  text: string;
  compact?: boolean;
}

export function Meter({ label, used, of, text, compact }: MeterProps) {
  // eslint-disable-next-line app/no-figures -- how full a disk is
  const percent = (used / of) * 100;
  return (
    <div className={compact ? 'flex items-center gap-2' : undefined}>
      <div className={cx('text-xs text-muted', !compact && 'mb-1.5 flex justify-between')}>
        <span>{label}</span> <span className="text-ink">{text}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-valuetext={text}
        className={cx('overflow-hidden rounded-sm bg-sunken', compact ? 'h-1.5 w-16' : 'h-2.5')}
      >
        <div
          className={cx('h-full', percent > 80 ? 'bg-warn' : 'bg-accent')}
          style={{ width: `${String(Math.max(percent, 2))}%` }}
        />
      </div>
    </div>
  );
}
