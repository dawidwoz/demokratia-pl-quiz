import { DatePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../auth/auth-messages';
import { AuthState } from '../auth/auth-state';
import { PartyResult, SavedResult } from '../quiz.models';
import { ResultsApi } from '../results-api';
import { LOGIN_REQUIRED, NOT_DELETED } from '../results-messages';
import { topParties } from './top-parties';
import { Banners } from '../ui/banners/banners';

type State = 'loading' | 'ready' | 'unauthenticated' | 'error';

/**
 * "Moje wyniki": the logged-in user's saved results, newest first, each with the top party (all
 * parties tied at the top) and a delete action with an inline confirmation. Only the owner can load
 * these; the API answers 401 otherwise. The page follows the signed-in user: a logout or another
 * account (also from another tab) clears what was shown.
 */
@Component({
  selector: 'app-my-results',
  imports: [Banners, DatePipe, RouterLink],
  templateUrl: './my-results.html',
  styleUrl: './my-results.scss',
})
export class MyResults {
  private readonly api = inject(ResultsApi);
  private readonly auth = inject(AuthState);
  private loading: Subscription | null = null;
  private deleting$: Subscription | null = null;

  protected readonly state = signal<State>('loading');
  protected readonly results = signal<SavedResult[]>([]);
  protected readonly error = signal<string | null>(null);
  /** Stays up while the page switches to another account. */
  protected readonly notice = signal<string | null>(null);
  /** Id of the result whose deletion waits for confirmation. */
  protected readonly confirming = signal<number | null>(null);
  protected readonly deleting = signal<number | null>(null);
  protected readonly loginRequired = LOGIN_REQUIRED;

  constructor() {
    effect(() => {
      if (!this.auth.ready()) return;
      const user = this.auth.user();
      untracked(() => (user ? this.load() : this.signedOut()));
    });
    inject(DestroyRef).onDestroy(() => {
      this.loading?.unsubscribe();
      this.deleting$?.unsubscribe();
    });
  }

  protected load(): void {
    this.clear();
    this.state.set('loading');
    this.loading = this.api.list().subscribe({
      next: (response) => {
        this.results.set(response.results);
        this.state.set('ready');
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  protected top(parties: PartyResult[]) {
    return topParties(parties);
  }

  protected askDelete(id: number): void {
    if (this.deleting() !== null) return;
    this.error.set(null);
    this.notice.set(null);
    this.confirming.set(id);
  }

  protected cancelDelete(): void {
    if (this.deleting() !== null) return; // too late to stop it
    this.confirming.set(null);
  }

  protected confirmDelete(id: number): void {
    const user = this.auth.user();
    if (!user || this.deleting() !== null) return;
    this.deleting.set(id);
    this.deleting$ = this.api.remove(id, user.id).subscribe({
      next: () => this.removed(id),
      error: (error: unknown) => {
        const problem = readProblem(error);
        // Already gone (deleted elsewhere or expired): the outcome the user asked for.
        if (problem.status === 404) return this.removed(id);
        this.deleting.set(null);
        this.confirming.set(null);
        if (problem.status === 401) return this.sessionEnded();
        if (problem.code === 'account_changed') {
          this.notice.set(NOT_DELETED);
          this.auth.refresh(); // the page then reloads for whoever is signed in now
          return;
        }
        this.error.set(genericMessage(problem));
      },
    });
  }

  /** Drops everything that belonged to the user shown so far. */
  private clear(): void {
    this.loading?.unsubscribe();
    this.deleting$?.unsubscribe();
    this.results.set([]);
    this.error.set(null);
    this.confirming.set(null);
    this.deleting.set(null);
  }

  private signedOut(): void {
    this.clear();
    this.state.set('unauthenticated');
  }

  private sessionEnded(): void {
    this.signedOut();
    this.auth.refresh(); // so the header shows it too
  }

  private removed(id: number): void {
    this.results.update((items) => items.filter((item) => item.id !== id));
    this.deleting.set(null);
    this.confirming.set(null);
  }

  private fail(error: unknown): void {
    const problem = readProblem(error);
    if (problem.status === 401) return this.sessionEnded();
    this.error.set(genericMessage(problem));
    this.state.set('error');
  }
}
