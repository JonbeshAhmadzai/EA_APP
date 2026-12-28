import { expect, it } from 'vitest';
import { match } from './match';

it('finds every typed word, in any order and without accents', () => {
  expect(match('TR Türkiye', 'turkiye')).toBe(1);
  expect(match('CI Côte d’Ivoire', 'ivoire cote')).toBe(1);
  expect(match('7604 Bars, rods and profiles', '7604 rods ')).toBe(1);
  expect(match('QA Qatar', 'qqqq')).toBe(0);
  expect(match('7604 Bars, rods and profiles', '7604 foil')).toBe(0);
});
