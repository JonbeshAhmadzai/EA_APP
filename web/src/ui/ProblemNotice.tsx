import type { Problem } from '../data/base';
import { Button } from './Button';
import { Notice } from './Status';

/** What went wrong, and a way to try again. */
export function ProblemNotice({ problem, onRetry }: { problem: Problem; onRetry?: () => void }) {
  return (
    <Notice
      tone="danger"
      title={problem.title}
      action={onRetry && <Button onClick={onRetry}>Try again</Button>}
    >
      {problem.message}
    </Notice>
  );
}
