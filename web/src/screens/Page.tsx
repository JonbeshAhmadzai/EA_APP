import type { ReactNode } from 'react';

interface Props {
  title: string;
  /** Stands before the title. */
  icon?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function Page({ title, icon, intro, actions, children }: Props) {
  return (
    <div className="px-6 py-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          {icon}
          <div>
            <h1 className="text-xl">{title}</h1>
            {intro && <p className="mt-0.5 max-w-prose text-muted">{intro}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
