import { Injectable, inject, signal } from '@angular/core';
import { Observable, Subscription, tap } from 'rxjs';

import { AuthApi } from './auth-api';
import { AuthUser, LoginResponse, StatusResponse } from './auth.models';

/**
 * Who is signed in, as a signal. The session itself lives in an HttpOnly cookie the browser manages,
 * so this service keeps the user in memory only: it must never touch localStorage, sessionStorage or
 * cookies (the quiz's anonymity contract, see QuizRun). It is started without being awaited, so a slow
 * or failing `/auth/me` never delays the quiz.
 */
@Injectable({ providedIn: 'root' })
export class AuthState {
  private readonly api = inject(AuthApi);
  private refreshing: Subscription | null = null;
  private rechecking: Subscription | null = null;

  /** Compared by value, so hearing about the same user again does not make pages reload. */
  readonly user = signal<AuthUser | null>(null, {
    equal: (a, b) => a?.id === b?.id && a?.email === b?.email && a?.role === b?.role,
  });
  /** False until the first `/auth/me` answer, so the header does not flash the wrong links. */
  readonly ready = signal(false);

  refresh(): void {
    this.refreshing = this.api.me().subscribe({
      next: (response) => {
        this.user.set(response.user);
        this.ready.set(true);
      },
      // The API being unreachable means "not signed in" for the header; the quiz is unaffected.
      error: () => {
        this.user.set(null);
        this.ready.set(true);
      },
    });
  }

  /**
   * Asks again who is signed in when the visitor comes back to this tab: tabs share one session cookie,
   * so someone may have logged out, or into another account, elsewhere. Does nothing for an anonymous
   * visitor. A failed request changes nothing, unlike refresh(): a lost connection is not a logout.
   */
  recheck(): void {
    if (this.user() === null || (this.rechecking && !this.rechecking.closed)) return;
    this.rechecking = this.api.me().subscribe({
      next: (response) => this.user.set(response.user),
      error: () => undefined,
    });
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.api.login(email, password).pipe(
      tap((response) => {
        this.user.set(response.user);
        this.ready.set(true);
      }),
    );
  }

  logout(): Observable<StatusResponse> {
    return this.api.logout().pipe(tap(() => this.user.set(null)));
  }

  deleteAccount(password: string, userId: number): Observable<StatusResponse> {
    return this.api.deleteAccount(password, userId).pipe(
      tap(() => {
        // An answer to an earlier question must not bring the deleted user back.
        this.refreshing?.unsubscribe();
        this.rechecking?.unsubscribe();
        this.user.set(null);
      }),
    );
  }
}
