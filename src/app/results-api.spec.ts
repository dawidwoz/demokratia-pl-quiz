import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../environments/environment';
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

  it('saves with the answers in the body and explicit consent', () => {
    api.save(101, [{ questionId: 5, answer: 'za' }]).subscribe();
    const req = http.expectOne(base);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      quizId: 101,
      answers: [{ questionId: 5, answer: 'za' }],
      consent: true,
    });
    req.flush({ result: {} });
  });

  it('lists, gets and deletes by id, with nothing in the query string', () => {
    api.list().subscribe();
    api.get(7).subscribe();
    api.remove(7).subscribe();
    const list = http.expectOne({ method: 'GET', url: base });
    expect(list.request.urlWithParams).toBe(base);
    list.flush({ results: [] });
    http.expectOne({ method: 'GET', url: `${base}/7` }).flush({ result: {} });
    http.expectOne({ method: 'DELETE', url: `${base}/7` }).flush({ status: 'ok' });
  });
});
