import { useNavigate } from '@tanstack/react-router';
import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { record } from '../accounts/account';
import type { Problem } from '../data/base';
import { problemOf } from '../data/useLoad';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { ProblemNotice } from '../ui/ProblemNotice';

/** Where a person plugs in a file. Then the analysis opens. */
export function FileDrop() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState('');
  const [problem, setProblem] = useState<Problem>();

  const read = (file: File | undefined) => {
    if (!file || reading) return;
    setProblem(undefined);
    setReading(file.name);
    import('../own/file')
      .then(({ openFile }) => openFile(file))
      .then(() => {
        // Not its name: the file is the person's own.
        record('opened_file', /\.xls[xm]$/i.test(file.name) ? 'Excel' : 'CSV or text');
        return navigate({ to: '/analysis/file' });
      })
      .catch((error: unknown) => {
        setProblem(problemOf(error));
      })
      .finally(() => {
        setReading('');
      });
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => {
          setOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          read(event.dataTransfer.files[0]);
        }}
        className={cx(
          'flex flex-wrap items-center gap-4 rounded-lg border-2 border-dashed px-5 py-5',
          over ? 'border-accent bg-accent-soft' : 'border-control bg-surface',
        )}
      >
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-on-accent"
        >
          <FileUp className="size-5" />
        </span>
        <div className="min-w-60 flex-1">
          <p className="text-lg font-semibold" role="status">
            {reading ? `Reading ${reading}…` : 'Plug in your Excel or CSV file'}
          </p>
          <p className="text-muted">
            Drop it here, or choose it. The report is made at once. The file stays on your computer.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          aria-label="Excel or CSV file"
          accept=".xlsx,.xlsm,.csv,.tsv,.txt"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            read(event.target.files?.[0]);
            // The same file can be chosen again.
            event.target.value = '';
          }}
        />
        <Button look="primary" disabled={Boolean(reading)} onClick={() => input.current?.click()}>
          Choose a file
        </Button>
      </div>
      {problem && <ProblemNotice problem={problem} />}
    </div>
  );
}
