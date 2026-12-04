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

export const navigationGroups: NavigationGroup[] = [
  {
    label: 'Planning',
    pages: [
      { path: overviewPath, label: 'Overview', title: 'Energy Overview', icon: LayoutDashboard },
      { path: '/energy-mix', label: 'Energy Mix', icon: ChartPie },
      { path: '/charging-planner', label: 'Charging Planner', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Charging',
    pages: [
      { path: '/charging-stations', label: 'Charging Stations', icon: PlugZap },
      { path: '/my-reservations', label: 'My Reservations', icon: ListChecks },
      { path: '/reservation-calendar', label: 'Reservation Calendar', icon: CalendarDays },
    ],
  },
];

export const settingsPage: WorkspacePage = {
  path: '/settings',
  label: 'Settings',
  icon: Settings,
};

export const workspacePages: (WorkspacePage & { group?: string })[] = [
  ...navigationGroups.flatMap(({ label, pages }) =>
    pages.map((page) => ({ ...page, group: label })),
  ),
  settingsPage,
];
