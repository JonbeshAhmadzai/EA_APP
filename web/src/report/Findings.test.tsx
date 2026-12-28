import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Findings } from './Findings';

afterEach(cleanup);

const show = (about: string, onEdit = vi.fn()) =>
  render(
    <Findings
      findings={[{ text: 'China had 5 t.', cells: [] }]}
      edited={{ 0: { own: 'Mine: 5 t.', about } }}
      onEdit={onEdit}
      shown={undefined}
      onShow={() => undefined}
    />,
  );

it('shows an edited sentence only next to the figures that it is about', () => {
  const { unmount } = show('China had 5 t.');
  expect(screen.getByText('Mine: 5 t.')).toBeTruthy();
  expect(screen.getByText('Edited by you')).toBeTruthy();
  unmount();
  show('China had 4 t.');
  expect(screen.getByText('China had 5 t.')).toBeTruthy();
  expect(screen.getByText(/The figures have changed.*Mine: 5 t\./)).toBeTruthy();
  expect(screen.queryByText('Edited by you')).toBeNull();
});

it('keeps the earlier version when nothing is changed', () => {
  const onEdit = vi.fn();
  show('China had 4 t.', onEdit);
  const edit = (text?: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Edit sentence 1' }));
    if (text) fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  };
  edit();
  expect(onEdit).not.toHaveBeenCalled();
  edit('New.');
  expect(onEdit).toHaveBeenCalledWith(0, { own: 'New.', about: 'China had 5 t.' });
});
