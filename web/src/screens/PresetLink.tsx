import { Link } from '@tanstack/react-router';
import type { Recent } from '../prototype/store';

/** Opens a report or a query with its own settings. */
export function PresetLink({ preset, children }: { preset: Recent; children: string }) {
  const look = 'font-medium text-accent underline underline-offset-2 hover:text-accent-hover';
  return preset.report ? (
    <Link
      to="/analysis/$report"
      params={{ report: preset.report }}
      search={preset.choice ?? {}}
      className={look}
    >
      {children}
    </Link>
  ) : (
    <Link to="/explorer" search={preset.query ?? {}} className={look}>
      {children}
    </Link>
  );
}
