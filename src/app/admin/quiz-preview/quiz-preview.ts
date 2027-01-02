import { DatePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../../auth/auth-messages';
import { AuthState } from '../../auth/auth-state';
import { AdminApi } from '../admin-api';
import { AdminDenied } from '../admin-denied';
import { AdminQuiz } from '../admin.models';
import { Banners } from '../../ui/banners/banners';

type State = 'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'not-found' | 'error';

/**
 * The stored questions in reading order, for proofreading. Leaves out weights and stances on purpose:
 * people taking the quiz do not see them either.
 */
@Component({
  selector: 'app-quiz-preview',
  imports: [Banners, AdminDenied, DatePipe, RouterLink],
  templateUrl: './quiz-preview.html',
  styleUrl: './quiz-preview.scss',
})
export class QuizPreview {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthState);
  private loading: Subscription | null = null;

  /** Route parameter (bound via withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly state = signal<State>('loading');
  protected readonly quiz = signal<AdminQuiz | null>(null);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      this.id();
      if (!this.auth.ready()) return;
      const user = this.auth.user();
      untracked(() => {
        if (user?.role === 'admin') this.load();
        else this.leave(user ? 'forbidden' : 'unauthenticated');
      });
    });
    inject(DestroyRef).onDestroy(() => this.loading?.unsubscribe());
  }

  protected load(): void {
    const id = Number(this.id());
    if (!(Number.isInteger(id) && id > 0)) return this.leave('not-found');
    this.leave('loading');
    this.loading = this.api.quiz(id).subscribe({
      next: ({ quiz }) => {
        this.quiz.set(quiz);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        const problem = readProblem(error);
        if (problem.status === 401 || problem.status === 403) {
          this.leave(problem.status === 401 ? 'unauthenticated' : 'forbidden');
          this.auth.refresh(); // so the header shows it too
        } else if (problem.status === 404) this.leave('not-found');
        else {
          this.error.set(genericMessage(problem));
          this.leave('error');
        }
      },
    });
  }

  private leave(state: State): void {
    this.loading?.unsubscribe();
    this.quiz.set(null);
    this.state.set(state);
  }
}
