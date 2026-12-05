import {
  CalendarDays,
  ChartPie,
  LayoutDashboard,
  ListChecks,
  PlugZap,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface WorkspacePage {
  path: string;
  label: string;
  title?: string;
  icon: LucideIcon;
}

interface NavigationGroup {
  label: string;
  pages: WorkspacePage[];
}

export const appName = 'EV Charging Planner';
export const overviewPath = '/overview';
export const paths = {
  mix: '/energy-mix',
  planner: '/charging-planner',
  stations: '/charging-stations',
  reservations: '/my-reservations',
  calendar: '/reservation-calendar',
  settings: '/settings',
};

export const navigationGroups: NavigationGroup[] = [
  {
    label: 'Planning',
    pages: [
      { path: overviewPath, label: 'Overview', title: 'Energy Overview', icon: LayoutDashboard },
      { path: paths.mix, label: 'Energy Mix', icon: ChartPie },
      { path: paths.planner, label: 'Charging Planner', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Charging',
    pages: [
      { path: paths.stations, label: 'Charging Stations', icon: PlugZap },
      { path: paths.reservations, label: 'My Reservations', icon: ListChecks },
      { path: paths.calendar, label: 'Reservation Calendar', icon: CalendarDays },
    ],
  },
];

export const settingsPage: WorkspacePage = {
  path: paths.settings,
  label: 'Settings',
  icon: Settings,
};

export const workspacePages: (WorkspacePage & { group?: string })[] = [
  ...navigationGroups.flatMap(({ label, pages }) =>
    pages.map((page) => ({ ...page, group: label })),
  ),
  settingsPage,
];
