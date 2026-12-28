import { useNavigate } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { Bookmark, Clock, Search as Glass } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { reports } from '../prototype/reports';
import { usePrototype, type Recent } from '../prototype/store';
import { useReturnFocus } from '../ui/focus';
import { ReportIcon } from './ReportIcon';
import { SECTIONS } from './sections';

const GROUP =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted';

function Item({
  value,
  icon,
  children,
  hint,
  onSelect,
}: {
  value: string;
  icon: ReactNode;
  children: ReactNode;
  hint?: string;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-accent-soft"
    >
      <span className="grid size-7 shrink-0 place-items-center [&>svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{children}</span>
        {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
      </span>
    </Command.Item>
  );
}

/** Opens any page, report or preset. Also with Ctrl+K. */
export function Search() {
  const [open, setOpen] = useState(false);
  const { presets, recent } = usePrototype();
  const navigate = useNavigate();
  const focus = useReturnFocus();

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      // Not on top of another dialog.
      if (!document.querySelector('[role=dialog]')) setOpen(true);
    };
    document.addEventListener('keydown', listen);
    return () => {
      document.removeEventListener('keydown', listen);
    };
  }, []);

  const go = (to: () => Promise<void>) => () => {
    focus.forget();
    setOpen(false);
    void to();
  };
  const visit = ({ report, choice, query }: Recent) =>
    report
      ? navigate({ to: '/analysis/$report', params: { report }, search: choice ?? {} })
      : navigate({ to: '/explorer', search: query ?? {} });

  return (
    <>
      <button
        type="button"
        onClick={() => {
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
            <Command
              label="Search"
              filter={(value, words) =>
                words
                  .toLowerCase()
                  .split(/\s+/)
                  .every((word) => value.toLowerCase().includes(word))
                  ? 1
                  : 0
              }
            >
              <Command.Input
                placeholder="Search reports, presets and pages"
                className="h-12 w-full border-b border-line bg-transparent px-4 text-lg outline-none placeholder:text-muted"
              />
              <Command.Empty className="px-3 py-6 text-center text-muted">
                Nothing found. Products and countries are in Code browser.
              </Command.Empty>
              <Command.List label="Results" className="max-h-[60vh] overflow-y-auto p-1.5">
                <Command.Group heading="Reports" className={GROUP}>
                  {reports.map(({ id, letter, title, question }) => (
                    <Item
                      key={id}
                      value={`${title} ${question}`}
                      icon={<ReportIcon letter={letter} small />}
                      hint={question}
                      onSelect={go(() =>
                        navigate({ to: '/analysis/$report', params: { report: id }, search: {} }),
                      )}
                    >
                      {title}
                    </Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Presets" className={GROUP}>
                  {presets.map((preset) => (
                    <Item
                      key={preset.id}
                      value={`${preset.name} ${preset.text} ${String(preset.id)}`}
                      icon={<Bookmark />}
                      hint={preset.text}
                      onSelect={go(() => visit(preset))}
                    >
                      {preset.name}
                    </Item>
                  ))}
                </Command.Group>
                {recent.length > 0 && (
                  <Command.Group heading="Opened recently" className={GROUP}>
                    {recent.map((one) => (
                      <Item
                        key={one.text}
                        value={`recent ${one.text}`}
                        icon={<Clock />}
                        onSelect={go(() => visit(one))}
                      >
                        {one.text}
                      </Item>
                    ))}
                  </Command.Group>
                )}
                <Command.Group heading="Pages" className={GROUP}>
                  {SECTIONS.map(({ to, label, icon: Icon }) => (
                    <Item
                      key={to}
                      value={`page ${label}`}
                      icon={<Icon />}
                      onSelect={go(() => navigate({ to }))}
                    >
                      {label}
                    </Item>
                  ))}
                </Command.Group>
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
