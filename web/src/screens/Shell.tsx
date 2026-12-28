import { Link, Outlet } from '@tanstack/react-router';
import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { monthLabel } from '../analysis/labels';
import { useSettings } from '../design/theme';
import { LATEST } from '../prototype/data';
import { usePrototype, type Preview } from '../prototype/store';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Status';
import { Onboarding } from './Onboarding';
import { WIDTH } from './Page';

const SECTIONS = [
  { to: '/', label: 'Home' },
  { to: '/explorer', label: 'Data explorer' },
  { to: '/analysis', label: 'Analysis' },
  { to: '/workspace', label: 'Workspace' },
  { to: '/presets', label: 'Presets' },
  { to: '/codes', label: 'Code browser' },
  { to: '/status', label: 'Data status' },
  { to: '/help', label: 'Help' },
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
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-2"
      >
        Skip to the content
      </a>
      <PreviewBar />
      <header className="bg-nav text-on-nav">
        <div className={cx(WIDTH, 'flex min-h-14 flex-wrap items-stretch gap-x-6')}>
          <p className="flex items-center py-2 leading-none font-semibold whitespace-nowrap [font-stretch:112%]">
            Comext <span className="mx-2 h-4 w-px bg-nav-muted" aria-hidden /> Aluminium Trade
          </p>
          <nav aria-label="Sections" className="flex flex-1 flex-wrap items-stretch">
            {SECTIONS.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === '/' }}
                className="flex min-h-10 items-center border-y-3 border-transparent px-2.5 whitespace-nowrap text-nav-muted hover:bg-nav-hover hover:text-on-nav focus-visible:-outline-offset-2 focus-visible:outline-on-nav aria-[current=page]:border-b-brand-blue aria-[current=page]:font-semibold aria-[current=page]:text-on-nav"
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-xs text-nav-muted">
            <p className="leading-snug">
              Data as of <strong className="font-semibold text-on-nav">{monthLabel(LATEST)}</strong>
              <br />
              Workspace <strong className="font-semibold text-on-nav">12 MB</strong>
            </p>
            <button
              type="button"
              className="grid size-8 place-items-center rounded-md text-on-nav hover:bg-nav-hover focus-visible:outline-on-nav [&_svg]:size-4"
              aria-label={dark ? 'Use the light theme' : 'Use the dark theme'}
              onClick={() => {
                setTheme(dark ? 'light' : 'dark');
              }}
            >
              {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
            </button>
          </div>
        </div>
      </header>
      {preview === 'offline' && (
        <div className={cx(WIDTH, 'py-3')}>
          <Notice tone="warn" title="Offline: cached data">
            You can open everything you viewed before. New figures need a connection.
          </Notice>
        </div>
      )}
      {preview === 'browser' && (
        <div className={cx(WIDTH, 'py-3')}>
          <Notice tone="warn" title="Use Chrome or Edge to save your workspace">
            In this browser, everything works until you close the tab. Presets, notes and extracted
            data are then lost. Back up your workspace first if you want to keep them.
          </Notice>
        </div>
      )}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
        <Outlet />
      </main>
      <footer className="border-t border-line text-xs text-muted">
        <p className={cx(WIDTH, 'py-3')}>
          Source: Eurostat Comext DS-045409. Version {__APP_VERSION__}
          <button
            type="button"
            className="ml-3 underline underline-offset-2 hover:text-ink"
            onClick={() => {
              setNews(true);
            }}
          >
            What’s new
          </button>
        </p>
      </footer>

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
