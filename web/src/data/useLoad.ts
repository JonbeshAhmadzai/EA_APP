import { useCallback, useEffect, useMemo, useState } from 'react';
import { Problem } from './base';

/** Results of this session, so that going back is immediate. */
const kept = new Map<string, unknown>();
const MOST = 60;
/** After the person's own data changed, it may be part of any result. */
export const forgetResults = () => {
  kept.clear();
};

export const problemOf = (error: unknown) => {
  if (error instanceof Problem) return error;
  console.error(error);
  return new Problem(
    'Something went wrong',
    `Try again, or reload the page. (${error instanceof Error ? error.message : String(error)})`,
  );
};

export interface Item<T> {
  /** Describes everything that `load` uses. */
  key: string;
  load: () => Promise<T>;
}

/** Loads several results. Each is there as soon as it can be, and undefined before that. */
export function useLoadAll<T>(items: Item<T>[]) {
  const all = items.map(({ key }) => key).join('\n');
  const [state, setState] = useState<{
    all: string;
    found: Map<string, T>;
    problem?: Problem | undefined;
  }>();
  const [attempt, setAttempt] = useState(0);

  // What is there already. It stays here when newer results take its place in `kept`.
  const before = useMemo(
    () => new Map(items.flatMap(({ key }) => (kept.has(key) ? [[key, kept.get(key) as T]] : []))),
    // The keys describe the items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, attempt],
  );

  useEffect(() => {
    let current = true;
    const found = new Map(before);
    for (const { key, load } of items) {
      if (before.has(key)) continue;
      load().then(
        (data) => {
          kept.set(key, data);
          const [oldest] = kept.keys();
          if (kept.size > MOST && oldest !== undefined) kept.delete(oldest);
          found.set(key, data);
          if (current)
            setState((old) => ({
              all,
              found: new Map(found),
              problem: old?.all === all ? old.problem : undefined,
            }));
        },
        (error: unknown) => {
          if (current) setState({ all, found: new Map(found), problem: problemOf(error) });
        },
      );
    }
    return () => {
      current = false;
    };
    // The keys describe the items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, attempt, before]);

  const own = state?.all === all ? state : undefined;
  return {
    data: items.map(({ key }) => own?.found.get(key) ?? before.get(key)),
    problem: own?.problem,
    retry: useCallback(() => {
      setState(undefined);
      setAttempt((old) => old + 1);
    }, []),
  };
}

export function useLoad<T>(item: Item<T> | undefined) {
  const { data, problem, retry } = useLoadAll(item ? [item] : []);
  return { data: data[0], problem, retry };
}

/** The newest value that was complete. It stays on the screen while the next one loads. */
export function useLast<T>(key: string, value: T, complete: boolean): T | undefined {
  const [last, setLast] = useState<{ key: string; value: T }>();
  if (complete && last?.key !== key) setLast({ key, value });
  return last?.value;
}
