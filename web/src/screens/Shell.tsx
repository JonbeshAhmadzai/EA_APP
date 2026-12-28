import { Link, Outlet } from '@tanstack/react-router';
import { Moon, Sun } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { monthLabel } from '../analysis/labels';
import { useSettings } from '../design/theme';
import { EXTRACTED, LATEST } from '../prototype/data';
import { usePrototype, type Preview } from '../prototype/store';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { Select } from '../ui/Field';
import { Meter, Notice } from '../ui/Status';
import { Onboarding } from './Onboarding';
import { WIDTH } from './Page';
import { Search } from './Search';
import { SECTIONS } from './sections';

const PREVIEWS: { value: Preview; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Nothing found' },
  { value: 'error', label: 'Error' },
  { value: 'offline', label: 'Offline' },
  { value: 'browser', label: 'Unsupported browser' },
];

function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-7">
      <path d="M2 22V13h5.5v9z" fill="var(--brand-blue)" />
      <path d="M9.25 22V8h5.5v14z" fill="var(--brand-yellow)" />
      <path d="M16.5 22V2H22v20z" fill="var(--brand-fuchsia)" />
    </svg>
  );
}

/** What is not real yet, and a way to see the screens when something is wrong. */
function PrototypeMenu() {
  const { preview, setPreview, setOnboarding } = usePrototype();
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="rounded-md bg-brand-yellow px-2 py-1 text-xs font-semibold text-brand-navy hover:opacity-85">
        Prototype
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          aria-label="About the prototype"
          className="z-50 w-80 space-y-3 rounded-lg border border-line bg-surface p-4 text-ink shadow-lg"
        >
          <p>
            Figures are real, for one selection per report. Presets and workspace contents are
            examples.
          </p>
          <Select
            label="Show screens as"
            value={preview}
            options={PREVIEWS}
            onChange={(value) => {
              setPreview(value as Preview);
              setOpen(false);
            }}
          />
          <Button
            onClick={() => {
              setOpen(false);
              setOnboarding(true);
            }}
          >
            Show the first-run guide
          </Button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const RAIL =
  'flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-xs leading-tight text-nav-muted hover:bg-nav-hover hover:text-on-nav focus-visible:outline-on-nav aria-[current=page]:bg-nav-current aria-[current=page]:font-semibold aria-[current=page]:text-on-nav';

export function Shell() {
  const { theme, setTheme } = useSettings();
  const { preview, message } = usePrototype();
  const [news, setNews] = useState(false);
  const dark = theme === 'dark';

  return (
    <div className="grid min-h-screen grid-cols-[5.5rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-2"
      >
        Skip to the content
      </a>
      <div className="sticky top-0 z-40 flex h-screen flex-col overflow-y-auto bg-nav px-1.5 pb-2 text-on-nav">
        <div className="grid h-12 shrink-0 place-items-center" aria-hidden>
          <Mark />
        </div>
        <nav aria-label="Sections" className="flex flex-1 flex-col gap-1 pt-1">
          {SECTIONS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === '/' }}
              className={cx(RAIL, to === '/status' && 'mt-auto')}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-12 items-center gap-6 border-b border-line bg-surface px-6">
          <p className="font-semibold whitespace-nowrap [font-stretch:112%]">
            Comext Aluminium Trade
          </p>
          <div className="flex flex-1 justify-center">
            <Search />
          </div>
          <div className="flex items-center gap-2">
            <PrototypeMenu />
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
          <div className={cx(WIDTH, 'py-3')}>
            <Notice tone="warn" title="Offline: cached data">
              You can open everything you viewed before. New figures need a connection.
            </Notice>
          </div>
        )}
        {preview === 'browser' && (
          <div className={cx(WIDTH, 'py-3')}>
            <Notice tone="warn" title="Use Chrome or Edge to save your workspace">
              In this browser, everything works until you close the tab. Presets, notes and
              extracted data are then lost. Back up your workspace first if you want to keep them.
            </Notice>
          </div>
        )}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <Outlet />
        </main>
        <footer className="sticky bottom-0 z-30 flex h-7 items-center gap-5 border-t border-line bg-surface px-6 text-xs whitespace-nowrap text-muted">
          <span>
            Data as of <strong className="font-semibold text-ink">{monthLabel(LATEST)}</strong>
          </span>
          <span className="flex-1 truncate">Eurostat Comext DS-045409, extracted {EXTRACTED}</span>
          <Meter compact label="Workspace" share={0.02} text="12 MB" />
          <button
            type="button"
            className="underline underline-offset-2 hover:text-ink"
            onClick={() => {
              setNews(true);
            }}
          >
            Version {__APP_VERSION__}
          </button>
        </footer>
      </div>

      <div role="status" className="fixed right-6 bottom-10 z-50">
        {message && (
          <p className="max-w-sm rounded-lg bg-ink px-3.5 py-2.5 text-surface shadow-lg">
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
