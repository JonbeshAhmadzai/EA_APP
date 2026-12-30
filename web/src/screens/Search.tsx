import { useNavigate } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { Bookmark, Clock, Search as Glass } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useWorkspace, type Opened } from '../data/workspace';
import { reports } from '../reports/reports';
import { useReturnFocus } from '../ui/focus';
import { rank } from '../ui/match';
import { ReportIcon } from './ReportIcon';
import { useGroups } from './sections';

const GROUP =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted';

interface Entry {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  go: () => Promise<void>;
}

/** Opens any page, report or preset. Also with Ctrl+K. */
export function Search() {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const list = useRef<HTMLDivElement>(null);
  // The best match is at the top.
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [typed]);
  const { presets, recent } = useWorkspace();
  const sections = useGroups().flatMap((group) => group.sections);
  const navigate = useNavigate();
  const focus = useReturnFocus();

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      // Not on top of another dialog.
      if (document.querySelector('[role=dialog]')) return;
      setTyped('');
      setOpen(true);
    };
    document.addEventListener('keydown', listen);
    return () => {
      document.removeEventListener('keydown', listen);
    };
  }, []);

  const visit = ({ report, choice, query }: Opened) =>
    report
      ? navigate({ to: '/analysis/$report', params: { report }, search: choice ?? {} })
      : navigate({ to: '/explorer', search: query ?? {} });
  const entries: Entry[] = [
    ...reports.map(({ id, letter, title, question }) => ({
      id,
      group: 'Reports',
      label: title,
      hint: question,
      icon: <ReportIcon letter={letter} small />,
      go: () => navigate({ to: '/analysis/$report', params: { report: id }, search: {} }),
    })),
    ...presets.map((preset) => ({
      id: `preset-${String(preset.id)}`,
      group: 'Presets',
      label: preset.name,
      hint: preset.text,
      icon: <Bookmark />,
      go: () => visit(preset),
    })),
    ...recent.map((one, index) => ({
      id: `recent-${String(index)}`,
      group: 'Opened recently',
      label: one.text,
      icon: <Clock />,
      go: () => visit(one),
    })),
    ...sections.map(({ to, label, icon: Icon }) => ({
      id: `page-${to}`,
      group: 'Pages',
      label,
      icon: <Icon />,
      go: () => navigate({ to }),
    })),
  ];
  const found = rank(entries, typed, ({ label, hint = '' }) => ({
    text: `${label} ${hint}`,
    exact: [label],
  }));
  // While searching, one list with the best match first.
  const groups = typed.trim() ? ['Results'] : [...new Set(found.map(({ group }) => group))];

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTyped('');
          setOpen(true);
        }}
        className="flex h-8 w-full max-w-md items-center gap-2 rounded-md border border-control bg-page px-2.5 text-left text-muted hover:bg-sunken"
      >
        <Glass className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate">Search reports, presets and pages</span>
        <kbd className="rounded-sm border border-line bg-surface px-1.5 font-sans text-xs">
          Ctrl K
        </kbd>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
          <Dialog.Content
            aria-describedby={undefined}
            onOpenAutoFocus={focus.onOpenAutoFocus}
            onCloseAutoFocus={focus.onCloseAutoFocus}
            className="fixed top-[12vh] left-1/2 z-50 w-[36rem] max-w-[94vw] -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-surface text-ink shadow-xl"
          >
            <Dialog.Title className="sr-only">Search</Dialog.Title>
            <Command label="Search" shouldFilter={false}>
              <Command.Input
                value={typed}
                onValueChange={setTyped}
                placeholder="Search reports, presets and pages"
                className="h-12 w-full border-b border-line bg-transparent px-4 text-lg outline-none placeholder:text-muted"
              />
              <Command.Empty className="px-3 py-6 text-center text-muted">
                Nothing found. Products and countries are in Code browser.
              </Command.Empty>
              <Command.List
                ref={list}
                label="Results"
                className="max-h-[60vh] overflow-y-auto p-1.5"
              >
                {found.length > 0 &&
                  groups.map((group) => (
                    <Command.Group key={group} heading={group} className={GROUP}>
                      {found
                        .filter((entry) => group === 'Results' || entry.group === group)
                        .map(({ id, label, hint, icon, go }) => (
                          <Command.Item
                            key={id}
                            value={id}
                            onSelect={() => {
                              focus.forget();
                              setOpen(false);
                              void go();
                            }}
                            className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-accent-soft"
                          >
                            <span
                              className="grid size-7 shrink-0 place-items-center [&>svg]:size-4"
                              aria-hidden
                            >
                              {icon}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{label}</span>
                              {hint && (
                                <span className="block truncate text-xs text-muted">{hint}</span>
                              )}
                            </span>
                          </Command.Item>
                        ))}
                    </Command.Group>
                  ))}
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
