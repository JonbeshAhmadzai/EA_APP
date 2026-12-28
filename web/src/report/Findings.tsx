import { Pencil, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Cell, Finding } from '../analysis/findings';
import type { Sentence } from '../data/workspace';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';

interface Props {
  /** In two columns, when there is room. */
  wide?: boolean;
  findings: Finding[];
  /** The person's own versions, by the number of the sentence. */
  edited: Record<number, Sentence>;
  onEdit: (index: number, sentence: Sentence | undefined) => void;
  /** The sentence whose cells are marked in the table. */
  shown: number | undefined;
  onShow: (index: number | undefined, cells: Cell[]) => void;
}

export function Findings({ wide, findings, edited, onEdit, shown, onShow }: Props) {
  const [editing, setEditing] = useState<number>();
  // After editing, the keyboard goes back to the pencil of that sentence.
  const pencils = useRef<(HTMLButtonElement | null)[]>([]);
  const back = useRef<number>(undefined);
  useEffect(() => {
    if (editing !== undefined || back.current === undefined) return;
    pencils.current[back.current]?.focus();
    back.current = undefined;
  });
  const stop = (index: number) => {
    back.current = index;
    setEditing(undefined);
  };
  if (!findings.length) return null;
  return (
    <section aria-label="Key findings">
      <h3 className="mb-1 text-sm">Key findings</h3>
      <p className="mb-2 text-xs text-muted">Select a sentence to see its figures in the table.</p>
      <ul className={cx('grid gap-x-6 gap-y-1', wide && 'lg:grid-cols-2')}>
        {findings.map(({ text, cells }, index) => {
          const mine = edited[index];
          // With other figures than when it was written, it may be wrong.
          const own = mine?.about === text ? mine.own : undefined;
          return (
            <li key={text} className="group flex items-start gap-1">
              {editing === index ? (
                <form
                  className="flex-1"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') stop(index);
                  }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = new FormData(event.currentTarget).get('sentence');
                    const sentence = typeof value === 'string' ? value.trim() : '';
                    // Saving without a change keeps the version that was about other figures.
                    if (sentence !== (own ?? text))
                      onEdit(
                        index,
                        sentence && sentence !== text ? { own: sentence, about: text } : undefined,
                      );
                    stop(index);
                  }}
                >
                  <textarea
                    name="sentence"
                    aria-label="Sentence"
                    defaultValue={own ?? text}
                    rows={4}
                    autoFocus
                    className="w-full rounded-md border border-control bg-surface p-2"
                  />
                  <div className="mt-1 flex gap-1.5">
                    <Button look="primary" type="submit">
                      Save
                    </Button>
                    <Button
                      onClick={() => {
                        stop(index);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    aria-pressed={shown === index}
                    onClick={() => {
                      if (shown === index) onShow(undefined, []);
                      else onShow(index, cells);
                    }}
                    className={cx(
                      'flex-1 rounded-md px-2 py-1.5 text-left leading-snug',
                      shown === index ? 'bg-mark' : 'hover:bg-sunken',
                    )}
                  >
                    {own ?? text}
                    {own && <span className="mt-0.5 block text-xs text-muted">Edited by you</span>}
                    {mine && !own && (
                      <span className="mt-0.5 block text-xs text-muted">
                        The figures have changed. You wrote before: “{mine.own}”
                      </span>
                    )}
                  </button>
                  <div className="flex flex-col">
                    <Button
                      look="quiet"
                      square
                      ref={(element) => {
                        pencils.current[index] = element;
                      }}
                      aria-label={`Edit sentence ${String(index + 1)}`}
                      onClick={() => {
                        setEditing(index);
                      }}
                    >
                      <Pencil aria-hidden className="size-3.5! text-muted" />
                    </Button>
                    {mine && (
                      <Button
                        look="quiet"
                        square
                        aria-label={`${own ? 'Restore' : 'Remove your version of'} sentence ${String(index + 1)}`}
                        onClick={() => {
                          onEdit(index, undefined);
                          pencils.current[index]?.focus();
                        }}
                      >
                        <RotateCcw aria-hidden className="size-3.5! text-muted" />
                      </Button>
                    )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
