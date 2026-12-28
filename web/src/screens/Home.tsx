import { Link } from '@tanstack/react-router';
import { monthLabel } from '../analysis/labels';
import { EXTRACTED, LATEST } from '../prototype/data';
import { reports } from '../prototype/reports';
import { usePrototype, type Recent } from '../prototype/store';

export function Home() {
  const { presets, recent } = usePrototype();
  return (
    <div className="px-6 py-8">
      <h1 className="max-w-3xl text-2xl leading-tight">
        EU aluminium trade, up to {monthLabel(LATEST)}
      </h1>
      <p className="mt-2 text-muted">Extracted from Eurostat on {EXTRACTED}.</p>

      <div className="mt-8 grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="reports">
          <h2 id="reports" className="mb-2 text-lg">
            What do you want to know?
          </h2>
          <ul className="overflow-hidden rounded-md border border-line bg-surface">
            {reports.map((report) => (
              <li key={report.id} className="border-b border-line last:border-0">
                <Link
                  to="/analysis/$report"
                  params={{ report: report.id }}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 py-2.5 hover:bg-accent-soft focus-visible:-outline-offset-2"
                >
                  <span className="font-medium">{report.question}</span>
                  <span className="text-sm text-muted">{report.title}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/explorer"
                className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 py-2.5 hover:bg-accent-soft focus-visible:-outline-offset-2"
              >
                <span className="font-medium">Something else: choose products and countries</span>
                <span className="text-sm text-muted">Data explorer</span>
              </Link>
            </li>
          </ul>
        </section>

        <section aria-labelledby="presets">
          <h2 id="presets" className="mb-2 text-lg">
            Your presets
          </h2>
          {presets.length ? (
            <ul className="space-y-3">
              {presets.slice(0, 5).map((preset) => (
                <li key={preset.id}>
                  <PresetLink preset={preset}>{preset.name}</PresetLink>
                  <p className="text-sm text-muted">{preset.text}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Save a report or a query as a preset to find it here.</p>
          )}
          {recent.length > 0 && (
            <>
              <h2 className="mt-7 mb-2 text-lg">Opened recently</h2>
              <ul className="space-y-2">
                {recent.map((one) => (
                  <li key={one.text}>
                    <PresetLink preset={one}>{one.text}</PresetLink>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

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
