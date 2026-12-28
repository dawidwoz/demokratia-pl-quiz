import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../environments/environment';
import { TERMS_VERSION } from './legal/legal.config';
import { ResultsApi } from './results-api';

describe('ResultsApi', () => {
  let api: ResultsApi;
  let http: HttpTestingController;
  const base = `${environment.apiBaseUrl}/results`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ResultsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('saves with the answers in the body, explicit consent, its version and the user shown', () => {
    api.save(101, [{ questionId: 5, answer: 'za' }], 3).subscribe();
    const req = http.expectOne(base);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      quizId: 101,
      answers: [{ questionId: 5, answer: 'za' }],
      consent: true,
      consentVersion: TERMS_VERSION,
    });
    expect(req.request.headers.get('X-Quiz-User')).toBe('3');
    req.flush({ result: {} });
  });

  it('lists, gets and deletes by id, with nothing in the query string', () => {
    api.list().subscribe();
    api.get(7).subscribe();
    api.remove(7, 3).subscribe();
    const list = http.expectOne({ method: 'GET', url: base });
    expect(list.request.urlWithParams).toBe(base);
    list.flush({ results: [] });
    http.expectOne({ method: 'GET', url: `${base}/7` }).flush({ result: {} });
    const remove = http.expectOne({ method: 'DELETE', url: `${base}/7` });
    expect(remove.request.headers.get('X-Quiz-User')).toBe('3');
    remove.flush({ status: 'ok' });
  });
});
