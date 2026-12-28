import {
  Activity,
  Bookmark,
  CircleQuestionMark,
  Database,
  FileChartColumn,
  House,
  ListTree,
  Table2,
} from 'lucide-react';

export const SECTIONS = [
  { to: '/', label: 'Home', icon: House },
  { to: '/explorer', label: 'Data explorer', icon: Table2 },
  { to: '/analysis', label: 'Analysis', icon: FileChartColumn },
  { to: '/workspace', label: 'Workspace', icon: Database },
  { to: '/presets', label: 'Presets', icon: Bookmark },
  { to: '/codes', label: 'Code browser', icon: ListTree },
  { to: '/status', label: 'Data status', icon: Activity },
  { to: '/help', label: 'Help', icon: CircleQuestionMark },
] as const;
