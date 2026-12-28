const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * For a searchable list: how well an option fits what was typed, from 0 (hide it) to 1. The best one is chosen with
 * Enter, so an exact code or name always comes first: NO is Norway, not Lebanon.
 * `exact` has the code and the name of the option. Accents don't matter.
 */
export function match(text: string, typed: string, exact: string[] = []): number {
  const search = plain(typed).trim();
  const names = exact.map(plain);
  if (names.includes(search)) return 1;
  if (names.some((name) => name.startsWith(search))) return 0.9;
  const searched = plain(text);
  const words = search.split(/\s+/);
  if (!words.every((word) => searched.includes(word))) return 0;
  const starts = searched.split(/[^\p{L}\p{N}]+/u);
  return words.every((word) => starts.some((start) => start.startsWith(word))) ? 0.7 : 0.4;
}

/** The options that fit, the best first. Equally good ones keep their order. Without a search: all of them. */
export function rank<T>(
  options: readonly T[],
  typed: string,
  read: (option: T) => { text: string; exact: string[] },
): T[] {
  if (!typed.trim()) return [...options];
  return (
    options
      .map((option) => {
        const { text, exact } = read(option);
        return { option, score: match(text, typed, exact) };
      })
      .filter(({ score }) => score > 0)
      // eslint-disable-next-line app/no-figures -- how well a text matches
      .toSorted((a, b) => b.score - a.score)
      .map(({ option }) => option)
  );
}
