import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';

import { AuthState } from './auth/auth-state';
import { Theme, ThemeState } from './theme';
import { Logo } from './ui/logo/logo';

const THEME_NAMES: Record<Theme, string> = {
  system: 'systemowy',
  light: 'jasny',
  dark: 'ciemny',
};

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, Logo],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '(window:focus)': 'auth.recheck()',
    '(document:visibilitychange)': 'recheckWhenVisible()',
  },
})
export class App {
  protected readonly auth = inject(AuthState);
  protected readonly theme = inject(ThemeState);
  private readonly router = inject(Router);

  protected readonly themeLabel = computed(
    () => `Motyw: ${THEME_NAMES[this.theme.theme()]}. Zmień na ${THEME_NAMES[this.theme.next()]}`,
  );
  /** Empty until the first change, so a screen reader hears nothing about the theme on page load. */
  protected readonly themeAnnouncement = signal('');

  protected changeTheme(): void {
    this.theme.change();
    this.themeAnnouncement.set(`Motyw: ${THEME_NAMES[this.theme.theme()]}`);
  }

  protected recheckWhenVisible(): void {
    if (document.visibilityState === 'visible') this.auth.recheck();
  }

  protected logout(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/'),
      // If the server could not end the session, ask it what is true instead of guessing.
      error: () => this.auth.refresh(),
    });
  }
}
