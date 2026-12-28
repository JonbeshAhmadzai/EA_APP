/** Names of files, and saving them. */
import { LATEST } from '../data/codes';

/** "Rolled: foil" as "Rolled-foil", and "Türkiye" as "Turkiye". */
export const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const fileName = (parts: string[], extension: string, month = LATEST) =>
  `${[...parts.map(slug), month].join('_')}.${extension}`;

export function save(name: string, content: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  // The browser needs the address until the download has started.
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 60_000);
}
