import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AuthState } from '../../auth/auth-state';
import { AuthUser } from '../../auth/auth.models';
import { QuizPreview } from './quiz-preview';

describe('QuizPreview', () => {
  const url = `${environment.apiBaseUrl}/admin/quizzes/7`;
  const admin: AuthUser = { id: 3, email: 'admin@example.com', role: 'admin' };
  let fixture: ComponentFixture<QuizPreview> | undefined;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;

  const shown = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);
  const open = (id: string, user: AuthUser | null) => {
    fixture?.destroy(); // the previous page, which would follow the new user
    auth.user.set(user);
    auth.ready.set(true);
    fixture = TestBed.createComponent(QuizPreview);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture?.detectChanges();
  };

  /** The text of each child element, with runs of whitespace collapsed. */
  const parts = (item: Element) =>
    Array.from(item.children, (child) => child.textContent?.replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    fixture = undefined;
    TestBed.configureTestingModule({
      imports: [QuizPreview],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
  });

  afterEach(() => http.verify()); // nothing but the admin endpoint was called

  it('shows the stored questions in order with their sources, without weights or stances', () => {
    open('7', admin);
    const question = (id: number, text: string, sourceUrl: string | null) => ({
      id,
      text,
      weight: 3,
      source: { label: `Druk ${id}`, url: sourceUrl, date: '2026-01-02' },
      stanceCount: 77,
    });
    http.expectOne({ method: 'GET', url }).flush({
      quiz: {
        id: 7,
        title: 'Sejm',
        description: 'Opis quizu',
        published: false,
        version: 1,
        updatedAt: '2026-12-28T10:00:00.000Z',
        partyIds: [1],
        questions: [question(12, 'Drugie?', 'https://sejm.gov.pl/12'), question(11, 'Inne?', null)],
        problems: [],
      },
    });
    fixture?.detectChanges();
    const items = Array.from(el.querySelectorAll('[data-testid="preview-question"]'));
    expect(items.map(parts)).toEqual([
      ['Pytanie 1 z 2', 'Drugie?', 'Źródło: Druk 12 (02.01.2026)'],
      ['Pytanie 2 z 2', 'Inne?', 'Źródło: Druk 11 (02.01.2026)'],
    ]);
    expect(items[0].querySelector('a')?.getAttribute('href')).toBe('https://sejm.gov.pl/12');
    expect(el.textContent).toContain('Opis quizu');
    expect(el.textContent).not.toMatch(/wag|stanowisk|77/i);
    expect(el.querySelector('input, button, select')).toBeNull();
  });

  it('loads nothing for visitors, ordinary users and impossible addresses', () => {
    open('7', null);
    expect(shown('login-required')).not.toBeNull();
    open('7', { ...admin, role: 'user' });
    expect(shown('forbidden')).not.toBeNull();
    open('abc', admin);
    expect(shown('not-found')).not.toBeNull();
  });

  it('says when the quiz is gone, and offers a retry after a failure', () => {
    open('7', admin);
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture?.detectChanges();
    shown('load-error')?.querySelector('button')?.click();
    http.expectOne(url).flush({}, { status: 404, statusText: 'Not Found' });
    fixture?.detectChanges();
    expect(shown('not-found')).not.toBeNull();
  });
});
