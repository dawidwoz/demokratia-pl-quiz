import { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a page whose changes are not saved. Closing the tab is handled by the page itself. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) =>
  !page.hasUnsavedChanges() ||
  window.confirm('Masz niezapisane zmiany. Opuścić stronę i je odrzucić?');
