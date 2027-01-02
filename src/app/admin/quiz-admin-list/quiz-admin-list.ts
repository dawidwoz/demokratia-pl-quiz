import { DatePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../../auth/auth-messages';
import { AuthState } from '../../auth/auth-state';
import { AdminApi } from '../admin-api';
import { AdminDenied } from '../admin-denied';
import { AdminQuizSummary } from '../admin.models';
import { Banners } from '../../ui/banners/banners';

type State = 'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'error';

/** Every quiz with its state, drafts included. Follows the signed-in user, like "Moje wyniki". */
@Component({
  selector: 'app-quiz-admin-list',
  imports: [Banners, AdminDenied, DatePipe, RouterLink],
  templateUrl: './quiz-admin-list.html',
  styleUrl: './quiz-admin-list.scss',
})
export class QuizAdminList {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthState);
  private loading: Subscription | null = null;

  protected readonly state = signal<State>('loading');
  protected readonly quizzes = signal<AdminQuizSummary[]>([]);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      if (!this.auth.ready()) return;
      const user = this.auth.user();
      untracked(() => {
        if (user?.role === 'admin') this.load();
        else this.deny(user ? 'forbidden' : 'unauthenticated');
      });
    });
    inject(DestroyRef).onDestroy(() => this.loading?.unsubscribe());
  }

  protected load(): void {
    this.loading?.unsubscribe();
    this.state.set('loading');
    this.loading = this.api.quizzes().subscribe({
      next: (response) => {
        this.quizzes.set(response.quizzes);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        const problem = readProblem(error);
        if (problem.status === 401 || problem.status === 403) {
          this.deny(problem.status === 401 ? 'unauthenticated' : 'forbidden');
          this.auth.refresh(); // so the header shows it too
          return;
        }
        this.error.set(genericMessage(problem));
        this.state.set('error');
      },
    });
  }

  private deny(reason: 'unauthenticated' | 'forbidden'): void {
    this.loading?.unsubscribe();
    this.quizzes.set([]);
    this.state.set(reason);
  }
}
