import {
  Activity,
  Bookmark,
  CircleQuestionMark,
  CloudDownload,
  Database,
  FileChartColumn,
  House,
  ListTree,
  Table2,
} from 'lucide-react';

/** The menu. The groups have a name when it is open, and a line between them when it is slim. */
export const GROUPS = [
  {
    name: 'Work',
    sections: [
      { to: '/', label: 'Home', icon: House },
      { to: '/extract', label: 'Get data', icon: CloudDownload },
      { to: '/analysis', label: 'Analysis', icon: FileChartColumn },
      { to: '/explorer', label: 'Data explorer', icon: Table2 },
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
] as const;

export const SECTIONS = GROUPS.flatMap(({ sections }) => [...sections]);
