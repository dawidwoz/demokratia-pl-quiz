import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { NEVER, Observable, of, throwError } from 'rxjs';

import { AuthState } from '../auth/auth-state';
import { AuthUser } from '../auth/auth.models';
import { QuizApi } from '../quiz-api';
import { Quiz, QuizResult, SavedResultResponse, SavedResultsResponse } from '../quiz.models';
import { ResultsApi } from '../results-api';
import { PREVIEW_QUIZ, PREVIEW_RESULT, PREVIEW_SAVED } from './preview-data';
import { Reply, Scenario } from './scenarios';

/**
 * Stands in for the three services QuizRun uses, one instance per preview tile. Sends no request and
 * stores nothing.
 */
@Injectable()
export class PreviewBackend
  implements
    Pick<QuizApi, 'getQuiz' | 'submitAnswers'>,
    Pick<ResultsApi, 'save' | 'list'>,
    Pick<AuthState, 'user' | 'ready' | 'refresh'>
{
  readonly user = signal<AuthUser | null>(null);
  readonly ready = signal(true);
  private scenario: Scenario = { title: '' };

  use(scenario: Scenario): void {
    this.scenario = scenario;
    this.user.set(scenario.signedIn ? { id: 1, email: 'podglad@example.org', role: 'user' } : null);
  }

  refresh(): void {
    // The preview user never changes.
  }

  getQuiz(): Observable<Quiz> {
    const load = this.scenario.load;
    if (load === 'no-questions') return of({ ...PREVIEW_QUIZ, questions: [] });
    return reply(load, { ...PREVIEW_QUIZ, isSample: this.scenario.sample ?? false });
  }

  submitAnswers(): Observable<QuizResult> {
    return reply(this.scenario.submit, PREVIEW_RESULT);
  }

  save(): Observable<SavedResultResponse> {
    return reply(this.scenario.save, { result: PREVIEW_SAVED });
  }

  list(): Observable<SavedResultsResponse> {
    return of({
      results: Array.from({ length: this.scenario.savedBefore ?? 0 }, () => PREVIEW_SAVED),
    });
  }
}

function reply<T>(kind: Reply | undefined, value: T): Observable<T> {
  if (kind === 'pending') return NEVER;
  if (typeof kind === 'number') return throwError(() => new HttpErrorResponse({ status: kind }));
  return of(value);
}
