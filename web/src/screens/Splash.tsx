import type { Problem } from '../data/base';
import { Mark } from '../ui/Mark';
import { ProblemNotice } from '../ui/ProblemNotice';

/** While the app starts, or when it can't. */
export function Splash({ problem, onRetry }: { problem?: Problem; onRetry?: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-lg text-center">
        <Mark className="mx-auto size-12" />
        <h1 className="mt-4 text-xl">Comext Aluminium Trade</h1>
        {problem && onRetry ? (
          <div className="mt-6 text-left">
            <ProblemNotice problem={problem} onRetry={onRetry} />
          </div>
        ) : (
          <p role="status" className="mt-2 text-muted">
            Opening the app…
          </p>
        )}
      </div>
    </main>
  );
}
