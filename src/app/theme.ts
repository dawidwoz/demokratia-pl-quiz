import { Injectable, signal } from '@angular/core';

export type Theme = 'system' | 'light' | 'dark';

/** The script in index.html reads the same key before the first paint (theme.spec.ts checks it). */
export const THEME_KEY = 'motyw';

const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };

/**
 * The chosen theme. It is stored only when the user chooses one, and "system" means no entry at all, as
 * the Polityka Prywatności says. When the browser blocks storage, a choice lasts until the page reloads.
 */
@Injectable({ providedIn: 'root' })
export class ThemeState {
  private readonly chosen = signal<Theme>(stored());
  readonly theme = this.chosen.asReadonly();

  next(): Theme {
    return NEXT[this.chosen()];
  }

  change(): void {
    const theme = this.next();
    this.chosen.set(theme);
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage is blocked: the choice still applies to this page.
    }
  }
}

function stored(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}
