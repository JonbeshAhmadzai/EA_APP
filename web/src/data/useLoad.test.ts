import { renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useLoadAll } from './useLoad';

it('keeps what was there when many other results come', async () => {
  const items = (names: string[]) =>
    names.map((key) => ({ key, load: () => Promise.resolve(`result ${key}`) }));
  const many = Array.from({ length: 70 }, (_, index) => `other ${String(index)}`);
  const { result, rerender } = renderHook(({ names }) => useLoadAll(items(names)), {
    initialProps: { names: ['first'] },
  });
  await waitFor(() => {
    expect(result.current.data).toEqual(['result first']);
  });
  rerender({ names: ['first', ...many] });
  await waitFor(() => {
    expect(result.current.data).toEqual(['first', ...many].map((name) => `result ${name}`));
  });
});
