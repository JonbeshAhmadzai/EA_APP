import { Link } from '@tanstack/react-router';
import { monthLabel } from '../analysis/labels';
import { EXTRACTED, LATEST } from '../prototype/data';
import { reports } from '../prototype/reports';
import { usePrototype, type Recent } from '../prototype/store';
import { Billets } from './Billets';
import { ReportIcon } from './ReportIcon';

export function Home() {
  const { presets, recent } = usePrototype();
  return (
    <div>
      <div className="relative overflow-hidden bg-brand-lavender px-6 py-9 text-on-nav">
        <Billets rows={4} className="absolute right-8 bottom-0 h-31" />
        <h1 className="relative max-w-2xl text-2xl leading-tight">
          EU aluminium trade, up to {monthLabel(LATEST)}
        </h1>
        <p className="relative mt-2">Extracted from Eurostat on {EXTRACTED}.</p>
      </div>

      <div className="grid px-6 py-7 gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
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
                  className="flex items-center gap-3 px-3 py-2 hover:bg-accent-soft focus-visible:-outline-offset-2"
                >
                  <ReportIcon letter={report.letter} />
                  <span className="flex-1 font-medium">{report.question}</span>
                  <span className="text-sm text-muted">{report.title}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/explorer"
                className="flex items-center gap-3 px-3 py-2 hover:bg-accent-soft focus-visible:-outline-offset-2"
              >
                <ReportIcon />
                <span className="flex-1 font-medium">
                  Something else: choose products and countries
                </span>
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
