import type { Route } from '@angular/router';

/** Thin shell: every page is a lazy-loaded feature library. */
export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    loadChildren: () =>
      import('@tradeweb/market-feature-dashboard').then((m) => m.DASHBOARD_ROUTES),
  },
  {
    path: 'settings',
    loadChildren: () => import('@tradeweb/market-feature-settings').then((m) => m.SETTINGS_ROUTES),
  },
  { path: '**', redirectTo: 'dashboard' },
];
