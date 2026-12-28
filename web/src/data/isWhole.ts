/* eslint-disable app/no-figures -- positions in a file */
/**
 * Whether a database file has all of its bytes. DuckDB in the browser doesn't answer any more after opening a
 * file that is cut off. The file starts with 4 kB that have "DUCK" in them, and then two headers of 4 kB. The
 * newest header has the number and the size of the blocks that follow.
 */
export function isWhole(content: Uint8Array): boolean {
  const header = 4096;
  const blocks = 3 * header;
  if (content.length < blocks) return false;
  if (new TextDecoder().decode(content.subarray(8, 12)) !== 'DUCK') return false;
  const view = new DataView(content.buffer, content.byteOffset);
  const read = (position: number) => Number(view.getBigUint64(position, true));
  const newest = read(header + 8) > read(2 * header + 8) ? header : 2 * header;
  return content.length >= blocks + read(newest + 32) * read(newest + 40);
}
