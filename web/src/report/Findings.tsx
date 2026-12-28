import { Pencil, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Cell, Finding } from '../analysis/findings';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';

interface Props {
  findings: Finding[];
  /** The person's own versions, by the number of the sentence. */
  edited: Record<number, string>;
  onEdit: (index: number, text: string | undefined) => void;
  /** The sentence whose cells are marked in the table. */
  shown: number | undefined;
  onShow: (index: number | undefined, cells: Cell[]) => void;
}

export function Findings({ findings, edited, onEdit, shown, onShow }: Props) {
  const [editing, setEditing] = useState<number>();
  if (!findings.length) return null;
  return (
    <section aria-label="Key findings">
      <h3 className="mb-1 text-sm">Key findings</h3>
      <p className="mb-2 text-xs text-muted">Select a sentence to see its figures in the table.</p>
      <ul className="space-y-1">
        {findings.map(({ text, cells }, index) => {
          const own = edited[index];
          return (
            <li key={text} className="group flex items-start gap-1">
              {editing === index ? (
                <form
                  className="flex-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = new FormData(event.currentTarget).get('sentence');
                    const sentence = typeof value === 'string' ? value.trim() : '';
                    onEdit(index, sentence && sentence !== text ? sentence : undefined);
                    setEditing(undefined);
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
                        setEditing(undefined);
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
                      shown === index ? 'bg-accent-soft' : 'hover:bg-sunken',
                    )}
                  >
                    {own ?? text}
                    {own && <span className="mt-0.5 block text-xs text-muted">Edited by you</span>}
                  </button>
                  <div className="flex flex-col">
                    <Button
                      look="quiet"
                      square
                      aria-label={`Edit sentence ${String(index + 1)}`}
                      onClick={() => {
                        setEditing(index);
                      }}
                    >
                      <Pencil aria-hidden className="size-3.5! text-muted" />
                    </Button>
                    {own && (
                      <Button
                        look="quiet"
                        square
                        aria-label={`Restore sentence ${String(index + 1)}`}
                        onClick={() => {
                          onEdit(index, undefined);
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
