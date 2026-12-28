import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../environments/environment';
import { StatusResponse } from './auth/auth.models';
import { SavedResultResponse, SavedResultsResponse, SubmittedAnswer } from './quiz.models';

/**
 * Thin typed wrapper over `/api/results` (a logged-in user's saved results). The session cookie
 * travels with same-origin requests. A save sends the answers once, in the POST body, so the server
 * can recompute the result; the server stores only the party percents. Nothing is written to
 * browser storage.
 */
@Injectable({ providedIn: 'root' })
export class ResultsApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/results`;

  /** `consent: true` is the user's explicit consent, given by ticking the box next to the button. */
  save(quizId: number, answers: SubmittedAnswer[]): Observable<SavedResultResponse> {
    return this.http.post<SavedResultResponse>(this.base, { quizId, answers, consent: true });
  }

  list(): Observable<SavedResultsResponse> {
    return this.http.get<SavedResultsResponse>(this.base);
  }

  get(id: number): Observable<SavedResultResponse> {
    return this.http.get<SavedResultResponse>(`${this.base}/${id}`);
  }

  remove(id: number): Observable<StatusResponse> {
    return this.http.delete<StatusResponse>(`${this.base}/${id}`);
  }
}
