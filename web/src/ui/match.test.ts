import { expect, it } from 'vitest';
import { countries as partners, divisions, products } from '../data/codes';
import { match, rank } from './match';

it('finds every typed word, in any order and without accents', () => {
  expect(match('TR Türkiye', 'turkiye')).toBeGreaterThan(0);
  expect(match('CI Côte d’Ivoire', 'ivoire cote')).toBeGreaterThan(0);
  expect(match('7604 Bars, rods and profiles', '7604 rods ')).toBeGreaterThan(0);
  expect(match('QA Qatar', 'qqqq')).toBe(0);
  expect(match('7604 Bars, rods and profiles', '7604 foil')).toBe(0);
});

it('puts the exact code or name before every other option', () => {
  const options = {
    partners: partners.map(({ code, name }) => [code, name]),
    products: [
      ...divisions.map(({ codes, name }) => [codes.join(' + '), name]),
      ...products
        .filter(({ level }) => level === 'HS4' || level === 'CN8')
        .map(({ code, description }) => [code, description]),
    ],
  };
  const best = (list: string[][], typed: string) =>
    rank(list, typed, (option) => ({ text: option.join(' '), exact: option }))[0];
  // Bauxite is both a division and a heading, with the same code.
  for (const list of Object.values(options))
    for (const option of list)
      expect(best(list, String(option[0]).toLowerCase())?.[0]).toBe(option[0]);
  // Montenegro also has an old code, without trade since 2018.
  for (const option of options.partners.filter(([code]) => code !== 'ME'))
    expect(best(options.partners, String(option[1]))).toBe(option);
  expect(best(options.partners, 'norw')).toEqual(['NO', 'Norway']);
  expect(best(options.partners, 'united st')).toEqual(['US', 'United States']);
});
