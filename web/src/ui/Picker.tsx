import { Command } from 'cmdk';
import { Check, ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from './cx';
import { Label } from './Field';
import { rank } from './match';

export interface PickerOption {
  value: string;
  label: string;
  /** Shown before the label, such as a code. */
  code?: string;
  group?: string;
  /** Shown when chosen, if the label is long. */
  short?: string;
}

interface Props {
  label: string;
  options: readonly PickerOption[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  /** Pick one, and close. */
  single?: boolean;
  placeholder?: string;
  className?: string;
}

/** A searchable list for long choices: products, partners, member states. */
export function Picker(props: Props) {
  const { label, options, selected, onChange, single, placeholder = 'Choose…', className } = props;
  const [open, setOpen] = useState(false);
  // What was chosen when the list opened comes first. It doesn't move while choosing.
  const [first, setFirst] = useState<readonly string[]>([]);
  const [typed, setTyped] = useState('');
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  // The best match is at the top.
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [typed]);
  const names = selected.map((value) => {
    const option = options.find((one) => one.value === value);
    return option?.short ?? option?.label ?? value;
  });
  const summary =
    names.length > 2 ? `${String(names.length)} selected` : names.join(', ') || placeholder;
  // While searching, one list with the best match first. Otherwise in groups.
  const listed = typed.trim()
    ? rank(options, typed, ({ code = '', label, value }) => ({
        text: `${code} ${label} ${value}`,
        // The code of a division with one heading is also the code of that heading, which is meant then.
        exact: [value, label],
      })).map((option) => ({ ...option, group: undefined }))
    : [
        ...options
          .filter(({ value }) => first.includes(value))
          .map((option) => ({ ...option, group: 'Chosen' })),
        ...options.filter(({ value }) => !first.includes(value)),
      ];
  const groups = [...new Set(listed.map((option) => option.group))];

  const toggle = (value: string) => {
    if (single) {
      onChange([value]);
      setOpen(false);
    } else if (selected.includes(value)) onChange(selected.filter((one) => one !== value));
    else onChange([...selected, value]);
  };

  return (
    <div className={className}>
      <Label id={id}>{label}</Label>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setFirst(selected);
            setTyped('');
          }
          setOpen(next);
        }}
      >
        <Popover.Trigger
          aria-labelledby={`${id} ${id}-value`}
          className="flex h-8 w-full items-center justify-between gap-2 rounded-md border border-control bg-surface px-2 text-left"
        >
          <span id={`${id}-value`} className={cx('truncate', !names.length && 'text-muted')}>
            {summary}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={4}
            aria-label={label}
            className="z-50 w-96 max-w-[90vw] rounded-md border border-line bg-surface text-ink shadow-lg"
          >
            <Command label={label} shouldFilter={false}>
              <Command.Input
                value={typed}
                onValueChange={setTyped}
                placeholder="Search by name or code"
                className="h-9 w-full border-b border-line bg-transparent px-3 outline-none placeholder:text-muted"
              />
              <Command.Empty className="px-2 py-3 text-muted">Nothing found.</Command.Empty>
              <Command.List
                ref={list}
                label={label}
                className="max-h-72 overflow-y-auto p-1"
                // Typing goes on searching after a click.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
              >
                {groups.map((group) => (
                  <Command.Group
                    key={group ?? ''}
                    heading={group}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted"
                  >
                    {listed
                      .filter((option) => option.group === group)
                      .map((option) => {
                        const chosen = selected.includes(option.value);
                        return (
                          <Command.Item
                            key={option.value}
                            value={option.value}
                            onSelect={() => {
                              toggle(option.value);
                            }}
                            className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 data-[selected=true]:bg-sunken"
                          >
                            <Check
                              className={cx('size-4 shrink-0 text-accent', !chosen && 'invisible')}
                              aria-hidden
                            />
                            {option.code && (
                              <span className="shrink-0 text-muted">{option.code}</span>
                            )}
                            <span className="truncate">{option.label}</span>
                            {chosen && <span className="sr-only">selected</span>}
                          </Command.Item>
                        );
                      })}
                  </Command.Group>
                ))}
              </Command.List>
            </Command>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
