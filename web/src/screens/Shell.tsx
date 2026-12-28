import { Link, Outlet } from '@tanstack/react-router';
import {
  Activity,
  Bookmark,
  CircleQuestionMark,
  Database,
  FileChartColumn,
  House,
  ListTree,
  Moon,
  Sun,
  Table2,
} from 'lucide-react';
import { useState } from 'react';
import { monthLabel } from '../analysis/labels';
import { useSettings } from '../design/theme';
import { LATEST } from '../prototype/data';
import { usePrototype, type Preview } from '../prototype/store';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Meter, Notice } from '../ui/Status';
import { Billets } from './Billets';
import { Onboarding } from './Onboarding';

const SECTIONS = [
  { to: '/', label: 'Home', icon: House },
  { to: '/explorer', label: 'Data explorer', icon: Table2 },
  { to: '/analysis', label: 'Analysis', icon: FileChartColumn },
  { to: '/workspace', label: 'Workspace', icon: Database },
  { to: '/presets', label: 'Presets', icon: Bookmark },
  { to: '/codes', label: 'Code browser', icon: ListTree },
  { to: '/status', label: 'Data status', icon: Activity },
  { to: '/help', label: 'Help', icon: CircleQuestionMark },
] as const;

const PREVIEWS: { value: Preview; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Nothing found' },
  { value: 'error', label: 'Error' },
  { value: 'offline', label: 'Offline' },
  { value: 'browser', label: 'Unsupported browser' },
];

function PreviewBar() {
  const { preview, setPreview, setOnboarding } = usePrototype();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-warn-soft px-6 py-1.5 text-sm">
      <p>
        <strong>Prototype.</strong> Figures are real, for one selection per report. Presets and
        workspace contents are examples.
      </p>
      <label className="flex items-center gap-1.5">
        Show screens as
        <select
          value={preview}
          onChange={(event) => {
            setPreview(event.target.value as Preview);
          }}
          className="rounded-sm border border-control bg-surface px-1 py-0.5"
        >
          {PREVIEWS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="underline underline-offset-2"
        onClick={() => {
          setOnboarding(true);
        }}
      >
        Show the first-run guide
      </button>
    </div>
  );
}

export function Shell() {
  const { theme, setTheme } = useSettings();
  const { preview, message } = usePrototype();
  const [news, setNews] = useState(false);
  const dark = theme === 'dark';

  return (
    <div className="grid min-h-screen grid-cols-[13.5rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-2"
      >
        Skip to the content
      </a>
      <aside className="sticky top-0 flex h-screen flex-col border-r border-line bg-nav text-on-nav">
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-5">
          <Billets rows={2} className="h-8 shrink-0" />
          <p className="leading-tight font-semibold [font-stretch:112%]">
            Comext
            <br />
            Aluminium Trade
          </p>
        </div>
        <nav aria-label="Sections" className="flex-1 space-y-0.5 overflow-y-auto px-2">
          {SECTIONS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === '/' }}
              className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-nav-muted hover:bg-nav-hover hover:text-on-nav focus-visible:outline-on-nav aria-[current=page]:bg-nav-current aria-[current=page]:font-semibold aria-[current=page]:text-on-nav"
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <footer className="px-4 py-3 text-xs text-nav-muted">
          Version {__APP_VERSION__}
          <button
            type="button"
            className="ml-2 underline underline-offset-2 hover:text-on-nav focus-visible:outline-on-nav"
            onClick={() => {
              setNews(true);
            }}
          >
            What’s new
          </button>
        </footer>
      </aside>

      <div className="flex min-w-0 flex-col">
        <PreviewBar />
        <header className="flex h-12 items-center justify-between gap-4 border-b border-line bg-surface px-6">
          <p>
            <span className="text-muted">Data as of</span>{' '}
            <strong className="font-semibold">{monthLabel(LATEST)}</strong>
          </p>
          <div className="flex items-center gap-4">
            <Meter compact label="Workspace" share={0.02} text="12 MB" />
            <Button
              look="quiet"
              square
              aria-label={dark ? 'Use the light theme' : 'Use the dark theme'}
              onClick={() => {
                setTheme(dark ? 'light' : 'dark');
              }}
            >
              {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
            </Button>
          </div>
        </header>
        {preview === 'offline' && (
          <div className="px-6 pt-4">
            <Notice tone="warn" title="Offline: cached data">
              You can open everything you viewed before. New figures need a connection.
            </Notice>
          </div>
        )}
        {preview === 'browser' && (
          <div className="px-6 pt-4">
            <Notice tone="warn" title="Use Chrome or Edge to save your workspace">
              In this browser, everything works until you close the tab. Presets, notes and
              extracted data are then lost. Back up your workspace first if you want to keep them.
            </Notice>
          </div>
        )}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <Outlet />
        </main>
      </div>

      <div role="status" className="fixed right-6 bottom-6 z-50">
        {message && (
          <p className="max-w-sm rounded-md bg-ink px-3.5 py-2.5 text-surface shadow-lg">
            {message}
          </p>
        )}
      </div>
      <Dialog
        open={news}
        onClose={() => {
          setNews(false);
        }}
        title="What’s new"
        description={`Version ${__APP_VERSION__}`}
        actions={
          <Button
            onClick={() => {
              setNews(false);
            }}
          >
            Close
          </Button>
        }
      >
        <ul className="list-disc space-y-1 pl-5">
          <li>Seven ready-made reports, with charts and key findings.</li>
          <li>Trade data from January 2018 to September 2026.</li>
        </ul>
      </Dialog>
      <Onboarding />
    </div>
  );
}
