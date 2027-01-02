import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../environments/environment';
import { AdminApi } from './admin-api';
import { readFieldErrors, saveMessage } from './admin-messages';

describe('AdminApi', () => {
  const base = `${environment.apiBaseUrl}/admin`;
  const quiz = { title: 'Quiz', description: null, partyIds: [1], questions: [] };

  it('reads without naming a user and names the page user on writes', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(AdminApi);
    const http = TestBed.inject(HttpTestingController);

    api.quizzes().subscribe();
    api.parties().subscribe();
    api.quiz(7).subscribe();
    api.positions(7).subscribe();
    for (const path of ['quizzes', 'parties', 'quizzes/7', 'quizzes/7/positions']) {
      const { request } = http.expectOne({ method: 'GET', url: `${base}/${path}` });
      expect(request.headers.has('X-Quiz-User')).toBe(false);
    }

    api.create(quiz, 3).subscribe();
    const create = http.expectOne({ method: 'POST', url: `${base}/quizzes` }).request;
    expect(create.body).toEqual(quiz);
    expect(create.headers.get('X-Quiz-User')).toBe('3');

    const update = { ...quiz, version: 2, removedQuestionIds: [5] };
    api.save(7, update, 3).subscribe();
    const save = http.expectOne({ method: 'POST', url: `${base}/quizzes/7` }).request;
    expect(save.body).toEqual(update);
    expect(save.headers.get('X-Quiz-User')).toBe('3');

    api.createParty('Nowa', 3).subscribe();
    api.renameParty(5, 'Inna', 3).subscribe();
    for (const [path, name] of [
      ['parties', 'Nowa'],
      ['parties/5', 'Inna'],
    ]) {
      const { request } = http.expectOne({ method: 'POST', url: `${base}/${path}` });
      expect(request.body).toEqual({ name });
      expect(request.headers.get('X-Quiz-User')).toBe('3');
    }

    const positions = { version: 2, positions: [], removedPartyIds: [1] };
    api.savePositions(7, 11, positions, 3).subscribe();
    const url = `${base}/quizzes/7/questions/11/positions`;
    const stances = http.expectOne({ method: 'POST', url }).request;
    expect(stances.body).toEqual(positions);
    expect(stances.headers.get('X-Quiz-User')).toBe('3');
    http.verify();
  });
});

describe('admin messages', () => {
  it('gives every refusal of a save its own message that says the changes are still there', () => {
    const problems = [
      { status: 401, code: 'unauthenticated' },
      { status: 403, code: 'forbidden' },
      { status: 409, code: 'account_changed' },
      { status: 409, code: 'quiz_changed' },
      { status: 422, code: 'quiz_published' },
      { status: 422, code: 'last_stance' },
      { status: 400, code: 'invalid_request' },
      { status: 413, code: 'payload_too_large' },
      { status: 404, code: null },
      { status: 429, code: 'rate_limited' },
      { status: 503, code: 'unavailable' },
      { status: 0, code: null },
    ];
    const messages = problems.map((problem) => saveMessage({ ...problem, reason: null }));
    expect(new Set(messages).size).toBe(problems.length);
    for (const message of messages) expect(message).toContain('nadal są w formularzu');
  });

  it('does not claim that nothing was saved when the server did not answer', () => {
    for (const status of [0, 502, 503]) {
      const problem = { status, code: null, reason: null };
      expect(saveMessage(problem)).toContain('Nie wiadomo, czy zmiany zostały zapisane');
      expect(saveMessage(problem)).toContain('Spróbuj zapisać ponownie');
      expect(saveMessage(problem, true)).toContain('sprawdź na liście quizów');
    }
  });

  it('reads field errors only from an answer about invalid fields', () => {
    const errors = [{ path: 'title', reason: 'required' }];
    const answer = (code: string) =>
      new HttpErrorResponse({ status: 422, error: { code, errors } });
    expect(readFieldErrors(answer('invalid_quiz'))).toEqual(errors);
    expect(readFieldErrors(answer('invalid_party'))).toEqual(errors);
    expect(readFieldErrors(answer('not_publishable'))).toEqual([]);
    expect(readFieldErrors(new HttpErrorResponse({ status: 502, error: '<html>' }))).toEqual([]);
    expect(readFieldErrors(new Error('x'))).toEqual([]);
  });
});
