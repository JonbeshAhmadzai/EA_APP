/** What the person did in the prototype. It is lost when the page closes. */
import { create } from 'zustand';
import type { QuerySearch } from './query';
import type { Choice } from './reports';

export interface Preset {
  id: number;
  name: string;
  /** The id of a report, or undefined for a Data explorer query. */
  report?: string;
  choice?: Choice;
  query?: QuerySearch;
  text: string;
}

/** A report or a query that was open before. */
export type Recent = Pick<Preset, 'report' | 'choice' | 'query' | 'text'>;

export interface Pull {
  id: number;
  name: string;
  extracted: string;
  rows: string;
  size: string;
}

/** Shows how the screens look when something is wrong. Only in the prototype. */
export type Preview = 'normal' | 'loading' | 'empty' | 'error' | 'offline' | 'browser';

interface State {
  preview: Preview;
  setPreview: (preview: Preview) => void;
  onboarding: boolean;
  setOnboarding: (open: boolean) => void;
  message: string;
  say: (message: string) => void;
  presets: Preset[];
  savePreset: (preset: Omit<Preset, 'id'>) => void;
  renamePreset: (id: number, name: string) => void;
  deletePreset: (id: number) => void;
  recent: Recent[];
  visit: (recent: Recent) => void;
  pulls: Pull[];
  deletePull: (id: number) => void;
  note: string;
  setNote: (note: string) => void;
  /** Edited sentences, by report, flow, measure and block. */
  sentences: Record<string, Record<number, string>>;
  editSentence: (key: string, index: number, text: string | undefined) => void;
}

const ONBOARDED = 'onboarded';
let nextId = 100;
let timer: ReturnType<typeof setTimeout> | undefined;

export const usePrototype = create<State>()((set) => ({
  preview: 'normal',
  setPreview: (preview) => {
    set({ preview });
  },
  onboarding: localStorage.getItem(ONBOARDED) === null,
  setOnboarding: (onboarding) => {
    if (!onboarding) localStorage.setItem(ONBOARDED, 'yes');
    set({ onboarding });
  },
  message: '',
  say: (message) => {
    set({ message });
    clearTimeout(timer);
    timer = setTimeout(() => {
      set({ message: '' });
    }, 6000);
  },
  presets: [
    {
      id: 1,
      name: 'Example: extrusions month by month',
      report: 'monthly_trend',
      text: 'EU27 imports from Extra-EU, tonnes',
    },
    {
      id: 2,
      name: 'Example: Turkish extrusions by member state',
      report: 'supplier_destinations',
      text: 'Imports from Türkiye, tonnes',
    },
    {
      id: 3,
      name: 'Example: two sheet codes, four suppliers',
      query: {},
      text: 'EU27 imports of 76061193 and 76061292, 2024-01 to 2026-09',
    },
  ],
  savePreset: (preset) => {
    set(({ presets }) => ({ presets: [...presets, { ...preset, id: nextId++ }] }));
  },
  renamePreset: (id, name) => {
    set(({ presets }) => ({
      presets: presets.map((preset) => (preset.id === id ? { ...preset, name } : preset)),
    }));
  },
  deletePreset: (id) => {
    set(({ presets }) => ({ presets: presets.filter((preset) => preset.id !== id) }));
  },
  recent: [],
  visit: (visited) => {
    set(({ recent }) => ({
      recent: [visited, ...recent.filter(({ text }) => text !== visited.text)].slice(0, 5),
    }));
  },
  pulls: [
    {
      id: 1,
      name: 'Example: 7604 to and from Norway, 2015 to 2017',
      extracted: '28 Dec 2026',
      rows: '1,240',
      size: '0.1 MB',
    },
  ],
  deletePull: (id) => {
    set(({ pulls }) => ({ pulls: pulls.filter((pull) => pull.id !== id) }));
  },
  note: '',
  setNote: (note) => {
    set({ note });
  },
  sentences: {},
  editSentence: (key, index, text) => {
    set(({ sentences }) => {
      const block = Object.fromEntries(
        Object.entries(sentences[key] ?? {}).filter(([one]) => one !== String(index)),
      );
      return {
        sentences: {
          ...sentences,
          [key]: text === undefined ? block : { ...block, [index]: text },
        },
      };
    });
  },
}));
