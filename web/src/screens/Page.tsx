import type { ReactNode } from 'react';
import { cx } from '../ui/cx';

interface Props {
  title: string;
  /** Stands before the title. */
  icon?: ReactNode;
  /** The colour of the line above the title, as a `border-t-…` class. */
  edge?: string;
  intro?: ReactNode;
  actions?: ReactNode;
  /** Settings that belong to the whole page, under the title. */
  settings?: ReactNode;
  children: ReactNode;
}

/** The width of everything on a page, also on very wide screens. */
export const WIDTH = 'mx-auto w-full max-w-[104rem] px-6';

export function Page({
  title,
  icon,
  edge = 'border-t-brand-lavender',
  intro,
  actions,
  settings,
  children,
}: Props) {
  return (
    <>
      <div className={cx('border-t-4 border-b border-b-line bg-surface', edge)}>
        <div className={cx(WIDTH, 'pt-4 pb-4')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              {icon}
              <div>
                <h1 className="text-xl">{title}</h1>
                {intro && <p className="max-w-prose text-muted">{intro}</p>}
              </div>
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
          {settings && <div className="mt-4 border-t border-line pt-3.5">{settings}</div>}
        </div>
      </div>
      <div className={cx(WIDTH, 'py-6')}>{children}</div>
    </>
  );
}
