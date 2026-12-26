export type AppRouteDefinition = {
  readonly path: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
};

export type NavigationItem = {
  readonly label: string;
  readonly description: string;
  readonly path: string;
};

export const appRouteDefinitions: AppRouteDefinition[] = [
  {
    path: '/sites',
    name: 'sites',
    title: 'Sites',
    description: 'Prepare the management surface for site creation, assignment, and health visibility.',
  },
  {
    path: '/custom-apps',
    name: 'customApps',
    title: 'My Apps',
    description: 'Manage your custom Frappe apps from GitHub or local directories.',
  },
  {
    path: '/benches',
    name: 'benches',
    title: 'Benches',
    description: 'Track bench creation, runtime state, and the actions users will rely on most.',
  },
  {
    path: '/activity',
    name: 'activity',
    title: 'Activity',
    description: 'Recent tasks and long-running operations across benches, sites, runtime, and system jobs.',
  },
  {
    path: '/diagnostics',
    name: 'diagnostics',
    title: 'Diagnostics',
    description: 'Monitor system health and fix runtime issues.',
  },
];

export const navigationIconMap: Record<string, string> = {
  '/sites': 'lucide-app-window',
  '/custom-apps': 'lucide-blocks',
  '/benches': 'lucide-boxes',
  '/activity': 'lucide-activity',
  '/diagnostics': 'lucide-zap',
};

export const navigationItems: NavigationItem[] = [
  {
    label: 'Sites',
    description: 'View and control the sites attached to each bench.',
    path: '/sites',
  },
  {
    label: 'My Apps',
    description: 'Manage custom apps.',
    path: '/custom-apps',
  },
  {
    label: 'Benches',
    description: 'Manage bench lifecycle, versions, and logs.',
    path: '/benches',
  },
  {
    label: 'Activity',
    description: 'Track recent and long-running operations.',
    path: '/activity',
  },
  {
    label: 'Diagnostics',
    description: 'Check Podman status and system health.',
    path: '/diagnostics',
  },
];
