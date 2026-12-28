import { useEffect, useRef, type ReactNode } from 'react';
import { cx } from '../ui/cx';
import { Tabs } from './Tabs';

interface Props {
  title: string;
  /** Stands before the title. */
  icon?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  /** Settings that belong to the whole page. They stay in view. */
  settings?: ReactNode;
  /** The blocks of a long page. */
  tabs?: { id: string; title: string }[];
  children: ReactNode;
}

/** The width of everything on a page, also on very wide screens. */
export const WIDTH = 'mx-auto w-full max-w-[104rem] px-6';
/** The height of the toolbar, in pixels. */
const TOOLBAR = 48;

export function Page({ title, icon, intro, actions, settings, tabs, children }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  // What the browser scrolls to must not end up behind the parts that stay in view.
  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      // eslint-disable-next-line app/no-figures -- pixels
      root.style.scrollPaddingTop = `${String(TOOLBAR + (bar.current?.offsetHeight ?? 0) + 16)}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (bar.current) observer.observe(bar.current);
    return () => {
      observer.disconnect();
      root.style.scrollPaddingTop = '';
    };
    // The tabs come with the figures.
  }, [tabs]);

  return (
    <>
      <div className={cx('bg-surface', !settings && 'border-b border-line')}>
        <div className={cx(WIDTH, 'flex flex-wrap items-center justify-between gap-3 py-3.5')}>
          <div className="flex items-center gap-3.5">
            {icon}
            <div>
              <h1 className="text-xl">{title}</h1>
              {intro && <p className="max-w-prose text-muted">{intro}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
      {settings && (
        <div ref={bar} className="sticky top-12 z-30 border-y border-line bg-surface shadow-xs">
          <div className={cx(WIDTH, 'pt-2.5')}>
            <div className="pb-2.5">{settings}</div>
            {tabs && <Tabs tabs={tabs} />}
          </div>
        </div>
      )}
      <div className={cx(WIDTH, 'py-6')}>{children}</div>
    </>
  );
}
