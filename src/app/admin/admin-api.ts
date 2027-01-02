import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  AdminPartiesResponse,
  AdminPartyResponse,
  AdminPositionsResponse,
  AdminQuizListResponse,
  AdminQuizResponse,
  PositionsUpdate,
  QuizInput,
  QuizUpdate,
} from './admin.models';

/**
 * Thin typed wrapper over `/api/admin`. The API checks the admin role on every request. Writes name the
 * user the page belongs to, and the API refuses them (409 account_changed) when the session is someone
 * else's by now, as in ResultsApi.
 */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/admin`;

  quizzes(): Observable<AdminQuizListResponse> {
    return this.http.get<AdminQuizListResponse>(`${this.base}/quizzes`);
  }

  parties(): Observable<AdminPartiesResponse> {
    return this.http.get<AdminPartiesResponse>(`${this.base}/parties`);
  }

  createParty(name: string, userId: number): Observable<AdminPartyResponse> {
    return this.http.post<AdminPartyResponse>(
      `${this.base}/parties`,
      { name },
      { headers: pageUser(userId) },
    );
  }

  renameParty(id: number, name: string, userId: number): Observable<AdminPartyResponse> {
    return this.http.post<AdminPartyResponse>(
      `${this.base}/parties/${id}`,
      { name },
      { headers: pageUser(userId) },
    );
  }

  quiz(id: number): Observable<AdminQuizResponse> {
    return this.http.get<AdminQuizResponse>(`${this.base}/quizzes/${id}`);
  }

  create(quiz: QuizInput, userId: number): Observable<AdminQuizResponse> {
    return this.http.post<AdminQuizResponse>(`${this.base}/quizzes`, quiz, {
      headers: pageUser(userId),
    });
  }

  save(id: number, quiz: QuizUpdate, userId: number): Observable<AdminQuizResponse> {
    return this.http.post<AdminQuizResponse>(`${this.base}/quizzes/${id}`, quiz, {
      headers: pageUser(userId),
    });
  }

  positions(id: number): Observable<AdminPositionsResponse> {
    return this.http.get<AdminPositionsResponse>(`${this.base}/quizzes/${id}/positions`);
  }

  /** Saves all stances of one question; answers with those of the whole quiz. */
  savePositions(
    id: number,
    questionId: number,
    update: PositionsUpdate,
    userId: number,
  ): Observable<AdminPositionsResponse> {
    return this.http.post<AdminPositionsResponse>(
      `${this.base}/quizzes/${id}/questions/${questionId}/positions`,
      update,
      { headers: pageUser(userId) },
    );
  }

  /** version: as last loaded; an older one is refused (409 quiz_changed). */
  setPublished(
    id: number,
    published: boolean,
    version: number,
    userId: number,
  ): Observable<AdminQuizResponse> {
    const action = published ? 'publish' : 'unpublish';
    return this.http.post<AdminQuizResponse>(
      `${this.base}/quizzes/${id}/${action}`,
      { version },
      { headers: pageUser(userId) },
    );
  }
}

const pageUser = (userId: number) => ({ 'X-Quiz-User': String(userId) });
