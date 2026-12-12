import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';
import { provideMarketProducer } from '@tradeweb/market-data-access';
import { provideLanguage } from '@tradeweb/shared-ui';
import { appRoutes } from './app.routes';

/** Zoneless by default (Angular ≥ 21): no zone.js, change detection is signal-driven. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      appRoutes,
      withComponentInputBinding(),
      withViewTransitions({ skipInitialTransition: true }),
    ),
    provideLanguage(),
    // Starts the single app-wide producer at bootstrap, whatever the first route.
    provideMarketProducer(),
  ],
};
