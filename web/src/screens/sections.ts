import {
  Activity,
  Bookmark,
  CircleQuestionMark,
  CloudDownload,
  Database,
  FileChartColumn,
  House,
  ListTree,
  ScrollText,
  Table2,
  UsersRound,
} from 'lucide-react';
import { allows, useAccount, type Right } from '../accounts/account';

interface Section {
  to:
    | '/'
    | '/extract'
    | '/analysis'
    | '/explorer'
    | '/workspace'
    | '/presets'
    | '/codes'
    | '/status'
    | '/help'
    | '/people'
    | '/activity';
  label: string;
  icon: typeof House;
  /** Only for people who may do this. */
  right?: Right;
}

/** The menu. The groups have a name when it is open, and a line between them when it is slim. */
const GROUPS: { name: string; sections: Section[] }[] = [
  {
    name: 'Work',
    sections: [
      { to: '/', label: 'Home', icon: House },
      { to: '/extract', label: 'Get data', icon: CloudDownload, right: 'work' },
      { to: '/analysis', label: 'Analysis', icon: FileChartColumn },
      { to: '/explorer', label: 'Data explorer', icon: Table2, right: 'work' },
    ],
  },
  {
    name: 'Saved',
    sections: [
      { to: '/workspace', label: 'Workspace', icon: Database },
      { to: '/presets', label: 'Presets', icon: Bookmark },
    ],
  },
  {
    name: 'About the data',
    sections: [
      { to: '/codes', label: 'Code browser', icon: ListTree },
      { to: '/status', label: 'Data status', icon: Activity },
      { to: '/help', label: 'Help', icon: CircleQuestionMark },
    ],
  },
  {
    name: 'Admin',
    sections: [
      { to: '/people', label: 'People', icon: UsersRound, right: 'manage' },
      { to: '/activity', label: 'Activity log', icon: ScrollText, right: 'manage' },
    ],
  },
];

export const SECTIONS = GROUPS.flatMap(({ sections }) => sections);

/** The menu of the person who is signed in. */
export function useGroups() {
  const level = useAccount(({ person }) => person?.level);
  return GROUPS.map(({ name, sections }) => ({
    name,
    sections: sections.filter(({ right }) => !right || allows(right, level)),
  })).filter(({ sections }) => sections.length);
}
