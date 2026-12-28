import { expect, it } from 'vitest';
import { isWhole } from './isWhole';

const BLOCK = 262_144;
/** A database file with the given number of blocks in its two headers. The first header is the newest. */
function file(blocks: number, older = 0) {
  const content = new Uint8Array(3 * 4096 + blocks * BLOCK);
  content.set(new TextEncoder().encode('DUCK'), 8);
  const view = new DataView(content.buffer);
  for (const [start, version, count] of [
    [4096, 2, blocks],
    [8192, 1, older],
  ] as const) {
    view.setBigUint64(start + 8, BigInt(version), true);
    view.setBigUint64(start + 32, BigInt(count), true);
    view.setBigUint64(start + 40, BigInt(BLOCK), true);
  }
  return content;
}

it('tells a whole database file from one that is cut off', () => {
  const content = file(3, 9);
  expect(isWhole(content)).toBe(true);
  expect(isWhole(content.subarray(0, content.length - 1))).toBe(false);
  expect(isWhole(content.subarray(0, 5000))).toBe(false);
  expect(isWhole(new Uint8Array())).toBe(false);
  expect(isWhole(new Uint8Array(50_000))).toBe(false);
  // Also when the bytes are a part of something longer.
  const longer = new Uint8Array(content.length + 100);
  longer.set(content, 100);
  expect(isWhole(longer.subarray(100))).toBe(true);
});
