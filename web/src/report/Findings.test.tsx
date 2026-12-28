import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Findings } from './Findings';

const show = (about: string) =>
  render(
    <Findings
      findings={[{ text: 'China had 5 t.', cells: [] }]}
      edited={{ 0: { own: 'Mine: 5 t.', about } }}
      onEdit={() => undefined}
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
