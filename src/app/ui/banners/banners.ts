import { Component, DestroyRef, ElementRef, afterNextRender, inject } from '@angular/core';

/**
 * The one place for a page's banners (`.notice`): directly under its heading, errors first, then results
 * of actions, then standing notes. A message about one field stays at the field instead.
 *
 * The button that caused a banner may be far down the page, so a new alert or status is scrolled into
 * view. Styles are global (styles.scss), because the banners belong to the page that uses this.
 */
@Component({ selector: 'app-banners', template: '<ng-content />' })
export class Banners {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const observer = new MutationObserver((changes) => this.reveal(changes));
    // Banners that are there from the start came with the page, so there is nothing to scroll to.
    afterNextRender(() => observer.observe(this.host, { childList: true }));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  private reveal(changes: MutationRecord[]): void {
    const isNews = changes
      .flatMap((change) => Array.from(change.addedNodes))
      .some((node) => node instanceof Element && node.matches('[role="alert"], [role="status"]'));
    if (!isNews) return;
    // The page sent the user to a wrong field: do not scroll away from it.
    if (document.activeElement?.getAttribute('aria-invalid') === 'true') return;
    if (this.host.closest('[inert]')) return; // a preview tile that is still playing
    // Optional call: jsdom, where the tests run, has no scrollIntoView.
    this.host.scrollIntoView?.({ block: 'nearest' });
  }
}
