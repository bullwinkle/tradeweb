import type { Routes } from '@angular/router';
import { SettingsPage } from './settings-page/settings-page';

export const SETTINGS_ROUTES: Routes = [
  { path: '', component: SettingsPage, title: 'Producer settings · TradeWeb' },
];
