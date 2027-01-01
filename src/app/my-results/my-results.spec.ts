import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { watchStorageWrites } from '../../testing/storage-watch';
import { AuthState } from '../auth/auth-state';
import { AuthUser } from '../auth/auth.models';
import { PartyResult, SavedResult } from '../quiz.models';
import { MyResults } from './my-results';
import { topParties } from './top-parties';

const party = (id: number, name: string, percent: number | null, counted = 4): PartyResult => ({
  id,
  name,
  percent,
  counted,
});

const saved = (id: number, parties: PartyResult[], quizTitle = 'Sejm X kadencji'): SavedResult => ({
  id,
  quizId: 101,
  quizTitle,
  savedAt: '2026-11-29T10:00:00.000Z',
  answered: 12,
  total: 20,
  parties,
});

const jan: AuthUser = { id: 3, email: 'jan@example.com', role: 'user' };
const ewa: AuthUser = { id: 4, email: 'ewa@example.com', role: 'user' };

describe('topParties', () => {
  it('returns every party tied at the top, in stored order', () => {
    expect(topParties([party(2, 'Beta', 70), party(1, 'Alfa', 70), party(3, 'Gamma', 40)])).toEqual(
      { names: ['Beta', 'Alfa'], percent: 70 },
    );
  });

  it('ignores parties without data, and reports "no data" when none has a percent', () => {
    expect(topParties([party(1, 'Alfa', null, 0), party(2, 'Beta', 0)])).toEqual({
      names: ['Beta'],
      percent: 0,
    });
    expect(topParties([party(1, 'Alfa', null, 0)])).toEqual({ names: [], percent: null });
    expect(topParties([])).toEqual({ names: [], percent: null });
  });
});

describe('MyResults', () => {
  let fixture: ComponentFixture<MyResults>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;
  const url = `${environment.apiBaseUrl}/results`;
  const meUrl = `${environment.apiBaseUrl}/auth/me`;

  const click = (selector: string, root: ParentNode = el) => {
    const target = root.querySelector<HTMLElement>(selector);
    if (!target) throw new Error(`no element for ${selector}`);
    target.click();
    fixture.detectChanges();
  };
  const items = () => Array.from(el.querySelectorAll('[data-testid="saved-result"]'));

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [MyResults],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    auth.user.set(jan);
    auth.ready.set(true);
    fixture = TestBed.createComponent(MyResults);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    expect(storage.writes()).toBe(0);
    storage.restore();
  });

  const flushList = (results: SavedResult[]) => {
    http.expectOne({ method: 'GET', url }).flush({ results });
    fixture.detectChanges();
  };

  it('lists saved results newest first with title, date, answered count and a detail link', () => {
    flushList([
      saved(9, [party(1, 'Alfa', 80)], 'Nowszy quiz'),
      saved(5, [party(1, 'Alfa', 60)], 'Starszy quiz'),
    ]);
    expect(items().map((item) => item.querySelector('.title')?.textContent?.trim())).toEqual([
      'Nowszy quiz',
      'Starszy quiz',
    ]);
    const first = items()[0];
    expect(first.querySelector('.title')?.getAttribute('href')).toBe('/moje-wyniki/9');
    expect(first.textContent).toContain('29.11.2026');
    expect(first.textContent).toContain('12 z 20 pytań');
  });

  it('shows all parties tied at the top together, and "brak danych" when no party has data', () => {
    flushList([
      saved(2, [party(2, 'Beta', 70), party(1, 'Alfa', 70), party(3, 'Gamma', 10)]),
      saved(1, [party(1, 'Alfa', null, 0)]),
    ]);
    const tops = items().map((item) =>
      item.querySelector('[data-testid="top-parties"]')?.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(tops[0]).toContain('Beta, Alfa');
    expect(tops[0]).toContain('70%');
    expect(tops[1]).toContain('brak danych');
  });

  it('says so when there are no saved results', () => {
    flushList([]);
    expect(el.querySelector('[data-testid="empty"]')?.textContent).toContain(
      'Nie masz jeszcze zapisanych wyników',
    );
  });

  it('asks the visitor to log in when the API answers 401', () => {
    http.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(meUrl).flush({ user: null }); // so the header shows it too
    fixture.detectChanges();
    const notice = el.querySelector('[data-testid="login-required"]');
    expect(notice?.textContent).toContain('Zaloguj się, aby zobaczyć zapisane wyniki');
    expect(notice?.querySelector('a[href="/logowanie"]')).not.toBeNull();
  });

  it('shows an error with a retry when the list cannot be loaded', () => {
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="load-error"]')).not.toBeNull();
    click('[data-testid="load-error"] button');
    flushList([saved(1, [party(1, 'Alfa', 50)])]);
    expect(items()).toHaveLength(1);
  });

  it('deletes a result only after confirmation and removes it from the list', () => {
    flushList([saved(2, [party(1, 'Alfa', 50)]), saved(1, [party(1, 'Alfa', 40)])]);
    click('[data-action="delete"]', items()[0]);
    http.expectNone(`${url}/2`);
    click('[data-action="cancel-delete"]', items()[0]);
    expect(items()[0].querySelector('[data-action="confirm-delete"]')).toBeNull();

    click('[data-action="delete"]', items()[0]);
    click('[data-action="confirm-delete"]', items()[0]);
    const request = http.expectOne({ method: 'DELETE', url: `${url}/2` });
    expect(request.request.headers.get('X-Quiz-User')).toBe('3');
    // Too late to cancel, and no second deletion can start meanwhile.
    for (const action of ['cancel-delete', 'delete']) {
      expect(el.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.disabled).toBe(true);
    }
    request.flush({ status: 'ok' });
    fixture.detectChanges();
    expect(items()).toHaveLength(1);
    expect(items()[0].querySelector('.title')?.getAttribute('href')).toBe('/moje-wyniki/1');
  });

  it('clears the results as soon as nobody is signed in', () => {
    flushList([saved(2, [party(1, 'Alfa', 50)])]);
    auth.user.set(null);
    fixture.detectChanges();
    expect(items()).toHaveLength(0);
    expect(el.querySelector('[data-testid="login-required"]')).not.toBeNull();
  });

  it('replaces the results when another account is signed in, and not for the same one', () => {
    flushList([saved(2, [party(1, 'Alfa', 50)], 'Quiz Jana')]);
    auth.user.set({ ...jan });
    fixture.detectChanges();
    http.expectNone(url);
    auth.user.set(ewa);
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Quiz Jana');
    flushList([saved(9, [party(1, 'Alfa', 50)], 'Quiz Ewy')]);
    expect(items()).toHaveLength(1);
  });

  it('says the result was NOT deleted when another account turned out to be signed in', () => {
    flushList([saved(2, [party(1, 'Alfa', 50)])]);
    click('[data-action="delete"]');
    click('[data-action="confirm-delete"]');
    http
      .expectOne(`${url}/2`)
      .flush({ status: 'error', code: 'account_changed' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(meUrl).flush({ user: ewa });
    fixture.detectChanges();
    flushList([]);
    expect(el.querySelector('[data-testid="account-changed"]')?.textContent).toContain(
      'Wynik nie został usunięty',
    );
  });

  it('treats a result already gone (404) as deleted, and keeps it on a server error', () => {
    flushList([saved(2, [party(1, 'Alfa', 50)]), saved(1, [party(1, 'Alfa', 40)])]);
    click('[data-action="delete"]', items()[0]);
    click('[data-action="confirm-delete"]', items()[0]);
    http.expectOne(`${url}/2`).flush({ status: 'not_found' }, { status: 404, statusText: 'NF' });
    fixture.detectChanges();
    expect(items()).toHaveLength(1);

    click('[data-action="delete"]', items()[0]);
    click('[data-action="confirm-delete"]', items()[0]);
    http.expectOne(`${url}/1`).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(items()).toHaveLength(1);
    expect(el.querySelector('[data-testid="delete-error"]')).not.toBeNull();
  });
});
