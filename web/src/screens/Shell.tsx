import { Link, Outlet } from '@tanstack/react-router';
import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react';
import { useState } from 'react';
import { monthLabel } from '../analysis/labels';
import { useSettings } from '../design/theme';
import { EXTRACTED, FIRST, LATEST, sizeLabel } from '../data/codes';
import { useConnection } from '../data/connection';
import { useMessage } from '../data/messages';
import { useWorkspace } from '../data/workspace';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { Mark } from '../ui/Mark';
import { Meter, Notice } from '../ui/Status';
import { Onboarding } from './Onboarding';
import { WIDTH } from './Page';
import { PersonMenu } from './PersonMenu';
import { Search } from './Search';
import { useGroups } from './sections';

/** Why the workspace is not kept, and what to do. */
const NOT_SAVED = {
  busy: {
    title: 'The app is already open in another tab',
    text: 'Your presets, notes and extracted data are there. What you save in this tab is lost when you close it. To use your workspace here, close the other tab and reload this page.',
  },
  unsupported: {
    title: 'Use Chrome or Edge to save your workspace',
    text: 'In this browser, everything works until you close the tab. Presets, notes and extracted data are then lost. Back up your workspace first if you want to keep them.',
  },
  broken: {
    title: 'Your workspace could not be opened',
    text: 'The reports still work, but what you save now is lost when you close the tab. Reload the page to try again. If that doesn’t help, start with an empty workspace, or restore a backup afterwards, in Workspace.',
  },
};

const ITEM =
  'flex items-center rounded-lg text-nav-muted hover:bg-nav-hover hover:text-on-nav focus-visible:outline-on-nav aria-[current=page]:bg-nav-current aria-[current=page]:font-semibold aria-[current=page]:text-on-nav';
const SLIM = 'flex-col gap-1 px-1 py-2 text-center text-xs leading-tight';
const OPEN = 'gap-3 px-3 py-2';

function Menu() {
  const { menuOpen: open, setMenuOpen } = useSettings();
  const groups = useGroups();
  const Fold = open ? PanelLeftClose : PanelLeftOpen;
  return (
    <div
      className={cx(
        'sticky top-0 z-40 flex h-screen flex-col overflow-y-auto bg-nav pb-2 text-on-nav',
        open ? 'px-3' : 'px-1.5',
      )}
    >
      <Link
        to="/"
        aria-label={open ? undefined : 'Comext Aluminium Trade'}
        className={cx(
          'flex h-12 shrink-0 items-center gap-2.5 rounded-lg focus-visible:-outline-offset-2 focus-visible:outline-on-nav',
          open ? 'px-2' : 'justify-center',
        )}
      >
        <Mark />
        {open && (
          <span className="leading-tight font-semibold [font-stretch:112%]">
            Comext <span className="block text-xs font-normal text-nav-muted">Aluminium Trade</span>
          </span>
        )}
      </Link>
      <nav aria-label="Sections" className="flex-1 pt-1">
        {groups.map(({ name, sections }, index) => (
          <div
            key={name}
            role="group"
            aria-label={name}
            className={cx(
              'space-y-0.5',
              index > 0 && (open ? 'mt-4' : 'mt-1.5 border-t border-nav-hover pt-1.5'),
            )}
          >
            {open && (
              <p aria-hidden className="px-3 pb-1 text-xs text-nav-muted">
                {name}
              </p>
            )}
            {sections.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === '/' }}
                className={cx(ITEM, open ? OPEN : SLIM)}
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                {label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <button
        type="button"
        aria-label={open ? undefined : 'Wide menu'}
        title={open ? undefined : 'Wide menu'}
        className={cx(ITEM, 'mt-2', open ? OPEN : 'justify-center py-2')}
        onClick={() => {
          setMenuOpen(!open);
        }}
      >
        <Fold className="size-5 shrink-0" aria-hidden />
        {open && 'Slim menu'}
      </button>
    </div>
  );
}

export function Shell() {
  const { theme, setTheme, menuOpen } = useSettings();
  const { offline } = useConnection();
  const { message } = useMessage();
  const { mode, used, quota } = useWorkspace();
  const [news, setNews] = useState(false);
  const dark = theme === 'dark';

  return (
    <div
      className={cx(
        'grid min-h-screen',
        menuOpen ? 'grid-cols-[13.5rem_minmax(0,1fr)]' : 'grid-cols-[5.5rem_minmax(0,1fr)]',
      )}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-2"
      >
        Skip to the content
      </a>
      <Menu />

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-12 items-center gap-6 border-b border-line bg-surface px-6">
          {!menuOpen && (
            <p className="font-semibold whitespace-nowrap [font-stretch:112%]">
              Comext Aluminium Trade
            </p>
          )}
          <div className={cx('flex flex-1', !menuOpen && 'justify-center')}>
            <Search />
          </div>
          <div className="flex items-center gap-2">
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
            <PersonMenu />
          </div>
        </header>
        {offline && (
          <div className={cx(WIDTH, 'py-3')}>
            <Notice tone="warn" title="Offline: cached data">
              You can open everything you viewed before. New figures need a connection.
            </Notice>
          </div>
        )}
        {mode && mode !== 'saved' && (
          <div className={cx(WIDTH, 'py-3')}>
            <Notice tone="warn" title={NOT_SAVED[mode].title}>
              {NOT_SAVED[mode].text}
            </Notice>
          </div>
        )}
        <main id="main" tabIndex={-1} className="@container min-w-0 flex-1 outline-none">
          <Outlet />
        </main>
        <footer className="sticky bottom-0 z-30 flex h-7 items-center gap-5 border-t border-line bg-surface px-6 text-xs whitespace-nowrap text-muted">
          <span>
            Data as of <strong className="font-semibold text-ink">{monthLabel(LATEST)}</strong>
          </span>
          <span className="flex-1 truncate">
            Eurostat Comext DS-045409, last extracted {EXTRACTED}
          </span>
          <Meter compact label="Workspace" used={used} of={quota} text={sizeLabel(used)} />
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
          <li>
            A new look: a menu that opens, a clearer Home and report cards that show the report.
          </li>
          <li>Choose HS2, HS4, HS6 or CN8 in Data explorer, and how every chart is drawn.</li>
          <li>Seven ready-made reports, with charts and key findings.</li>
          <li>
            Trade data from {monthLabel(FIRST)} to {monthLabel(LATEST)}.
          </li>
          <li>Extract other months directly from Eurostat in Data explorer.</li>
          <li>Export every report to Excel, and every chart as a picture.</li>
          <li>
            Presets, notes and extracted data are kept in this browser. Back them up in Workspace.
          </li>
        </ul>
      </Dialog>
      <Onboarding />
    </div>
  );
}
