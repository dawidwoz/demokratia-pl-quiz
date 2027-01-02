import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../auth/auth-messages';
import { AuthState } from '../auth/auth-state';
import { SavedResult } from '../quiz.models';
import { ResultsApi } from '../results-api';
import { IMAGE_FAILED, IMAGE_READY, LOGIN_REQUIRED, NOT_DELETED } from '../results-messages';
import { PartyResults } from '../ui/party-results/party-results';
import { ImageOutcome, ResultImage } from '../ui/result-image/result-image';
import { Banners } from '../ui/banners/banners';

type State = 'loading' | 'ready' | 'unauthenticated' | 'not-found' | 'error';

/**
 * One saved result of the logged-in user: every party with its percent and the number of questions
 * it is based on. A saved result keeps only these scores (no answers, no stances), so there is no
 * "why" section, and the quiz content may have changed since it was saved. Like the list, the page
 * follows the signed-in user.
 */
@Component({
  selector: 'app-saved-result',
  imports: [Banners, DatePipe, PartyResults, ResultImage, RouterLink],
  templateUrl: './saved-result.html',
  styleUrl: './saved-result.scss',
})
export class SavedResultPage {
  private readonly api = inject(ResultsApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthState);
  private loading: Subscription | null = null;
  private deleting$: Subscription | null = null;

  /** Route parameter `id` (bound via withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly state = signal<State>('loading');
  protected readonly result = signal<SavedResult | null>(null);
  /** How the image export of this result ended. */
  protected readonly imageOutcome = linkedSignal<unknown, ImageOutcome>({
    source: this.result,
    computation: () => null,
  });
  protected readonly imageReady = IMAGE_READY;
  protected readonly imageFailed = IMAGE_FAILED;
  protected readonly error = signal<string | null>(null);
  /** Stays up while the page switches to another account. */
  protected readonly notice = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);
  protected readonly loginRequired = LOGIN_REQUIRED;

  constructor() {
    // The component is reused when only the id changes, so reload whenever it does, and also when
    // someone else is signed in.
    effect(() => {
      this.id();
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
        if (problem.status === 401) this.sessionEnded();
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
    this.notice.set(null);
    this.confirming.set(true);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return; // too late to stop it
    this.confirming.set(false);
  }

  protected confirmDelete(): void {
    const result = this.result();
    const user = this.auth.user();
    if (!result || !user || this.deleting()) return;
    this.deleting.set(true);
    this.deleting$ = this.api.remove(result.id, user.id).subscribe({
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
    this.result.set(null);
    this.error.set(null);
    this.confirming.set(false);
    this.deleting.set(false);
  }

  private signedOut(): void {
    this.clear();
    this.state.set('unauthenticated');
  }

  private sessionEnded(): void {
    this.signedOut();
    this.auth.refresh(); // so the header shows it too
  }
}
