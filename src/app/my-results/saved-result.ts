import { DatePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../auth/auth-messages';
import { SavedResult } from '../quiz.models';
import { ResultsApi } from '../results-api';
import { LOGIN_REQUIRED } from '../results-messages';

type State = 'loading' | 'ready' | 'unauthenticated' | 'not-found' | 'error';

/**
 * One saved result of the logged-in user: every party with its percent and the number of questions
 * it is based on. A saved result keeps only these scores (no answers, no stances), so there is no
 * "why" section, and the quiz content may have changed since it was saved.
 */
@Component({
  selector: 'app-saved-result',
  imports: [DatePipe, RouterLink],
  templateUrl: './saved-result.html',
  styleUrl: './saved-result.scss',
})
export class SavedResultPage {
  private readonly api = inject(ResultsApi);
  private readonly router = inject(Router);
  private loading: Subscription | null = null;
  private deleting$: Subscription | null = null;

  /** Route parameter `id` (bound via withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly state = signal<State>('loading');
  protected readonly result = signal<SavedResult | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);
  protected readonly loginRequired = LOGIN_REQUIRED;

  constructor() {
    // The component is reused when only the id changes, so reload whenever it does.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      this.loading?.unsubscribe();
      this.deleting$?.unsubscribe();
    });
  }

  protected load(): void {
    this.loading?.unsubscribe();
    this.deleting$?.unsubscribe();
    this.result.set(null);
    this.error.set(null);
    this.confirming.set(false);
    this.deleting.set(false);
    const id = Number(this.id());
    if (!Number.isInteger(id) || id < 1) {
      this.state.set('not-found');
      return;
    }
    this.state.set('loading');
    this.loading = this.api.get(id).subscribe({
      next: (response) => {
        this.result.set(response.result);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        const problem = readProblem(error);
        if (problem.status === 401) this.state.set('unauthenticated');
        else if (problem.status === 404) this.state.set('not-found');
        else {
          this.error.set(genericMessage(problem));
          this.state.set('error');
        }
      },
    });
  }

  protected askDelete(): void {
    this.error.set(null);
    this.confirming.set(true);
  }

  protected cancelDelete(): void {
    this.confirming.set(false);
  }

  protected confirmDelete(): void {
    const result = this.result();
    if (!result || this.deleting()) return;
    this.deleting.set(true);
    this.deleting$ = this.api.remove(result.id).subscribe({
      next: () => void this.router.navigateByUrl('/moje-wyniki'),
      error: (error: unknown) => {
        const problem = readProblem(error);
        this.deleting.set(false);
        this.confirming.set(false);
        // Already gone: the outcome the user asked for.
        if (problem.status === 404) {
          void this.router.navigateByUrl('/moje-wyniki');
          return;
        }
        if (problem.status === 401) {
          this.state.set('unauthenticated');
          return;
        }
        this.error.set(genericMessage(problem));
      },
    });
  }
}
