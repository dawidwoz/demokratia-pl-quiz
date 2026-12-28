import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../auth/auth-messages';
import { PartyResult, SavedResult } from '../quiz.models';
import { ResultsApi } from '../results-api';
import { LOGIN_REQUIRED } from '../results-messages';
import { topParties } from './top-parties';

type State = 'loading' | 'ready' | 'unauthenticated' | 'error';

/**
 * "Moje wyniki": the logged-in user's saved results, newest first, each with the top party (all
 * parties tied at the top) and a delete action with an inline confirmation. Only the owner can load
 * these; the API answers 401 otherwise.
 */
@Component({
  selector: 'app-my-results',
  imports: [DatePipe, RouterLink],
  templateUrl: './my-results.html',
  styleUrl: './my-results.scss',
})
export class MyResults {
  private readonly api = inject(ResultsApi);
  private loading: Subscription | null = null;
  private deleting$: Subscription | null = null;

  protected readonly state = signal<State>('loading');
  protected readonly results = signal<SavedResult[]>([]);
  protected readonly error = signal<string | null>(null);
  /** Id of the result whose deletion waits for confirmation. */
  protected readonly confirming = signal<number | null>(null);
  protected readonly deleting = signal<number | null>(null);
  protected readonly loginRequired = LOGIN_REQUIRED;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => {
      this.loading?.unsubscribe();
      this.deleting$?.unsubscribe();
    });
  }

  protected load(): void {
    this.loading?.unsubscribe();
    this.state.set('loading');
    this.error.set(null);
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
    this.error.set(null);
    this.confirming.set(id);
  }

  protected cancelDelete(): void {
    this.confirming.set(null);
  }

  protected confirmDelete(id: number): void {
    if (this.deleting() !== null) return;
    this.deleting.set(id);
    this.deleting$ = this.api.remove(id).subscribe({
      next: () => this.removed(id),
      error: (error: unknown) => {
        const problem = readProblem(error);
        // Already gone (deleted elsewhere or expired): the outcome the user asked for.
        if (problem.status === 404) return this.removed(id);
        this.deleting.set(null);
        this.confirming.set(null);
        if (problem.status === 401) {
          this.state.set('unauthenticated');
          return;
        }
        this.error.set(genericMessage(problem));
      },
    });
  }

  private removed(id: number): void {
    this.results.update((items) => items.filter((item) => item.id !== id));
    this.deleting.set(null);
    this.confirming.set(null);
  }

  private fail(error: unknown): void {
    const problem = readProblem(error);
    if (problem.status === 401) {
      this.state.set('unauthenticated');
      return;
    }
    this.error.set(genericMessage(problem));
    this.state.set('error');
  }
}
