const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** For a searchable list: 1 if the text has every word that was typed, also without accents. Otherwise 0. */
export function match(text: string, typed: string): number {
  const searched = plain(text);
  return plain(typed)
    .split(/\s+/)
    .every((word) => searched.includes(word))
    ? 1
    : 0;
}
