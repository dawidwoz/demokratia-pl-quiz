import { Routes } from '@angular/router';

// Production: the SPA and the API share one origin on vh.pl, so a relative base URL works (no CORS).
export const environment = {
  apiBaseUrl: '/api',
  /** Pages for developers only; always empty here, so production contains none of them. */
  devRoutes: [] as Routes,
};
