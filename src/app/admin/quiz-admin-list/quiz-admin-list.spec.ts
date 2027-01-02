import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AuthState } from '../../auth/auth-state';
import { AuthUser } from '../../auth/auth.models';
import { QuizAdminList } from './quiz-admin-list';

describe('QuizAdminList', () => {
  const url = `${environment.apiBaseUrl}/admin/quizzes`;
  const meUrl = `${environment.apiBaseUrl}/auth/me`;
  const admin: AuthUser = { id: 3, email: 'admin@example.com', role: 'admin' };
  let fixture: ComponentFixture<QuizAdminList>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;

  const shown = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);
  const signIn = (user: AuthUser | null) => {
    auth.user.set(user);
    auth.ready.set(true);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [QuizAdminList],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    fixture = TestBed.createComponent(QuizAdminList);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('loads nothing until it is known who is signed in, nor for anyone but an admin', () => {
    http.expectNone(url);
    signIn(null);
    expect(shown('login-required')).not.toBeNull();
    signIn({ ...admin, role: 'user' });
    expect(shown('forbidden')?.textContent).toContain('Brak dostępu');
    http.expectNone(url);
  });

  it('lists drafts and published quizzes with their numbers and a link to the editor', () => {
    signIn(admin);
    const quiz = { questionCount: 20, partyCount: 8, updatedAt: '2026-12-28T10:00:00.000Z' };
    http.expectOne(url).flush({
      quizzes: [
        { id: 101, title: 'Sejm', published: true, ...quiz },
        { id: 102, title: 'Nowy', published: false, ...quiz },
      ],
    });
    fixture.detectChanges();
    const items = Array.from(el.querySelectorAll('[data-testid="admin-quiz"]'));
    expect(items.map((item) => item.querySelector('.badge')?.textContent)).toEqual([
      'Opublikowany',
      'Wersja robocza',
    ]);
    expect(items[0].querySelector('a')?.getAttribute('href')).toBe('/admin/quizy/101');
    expect(items[0].textContent).toMatch(/Pytania: 20 · Partie: 8 .*28\.12\.2026/s);
    expect(el.querySelector('a[href="/admin/quizy/nowy"]')).not.toBeNull();
    expect(el.querySelector('a[href="/admin/partie"]')).not.toBeNull();
  });

  it('hides the list when the API says the role or the session is gone', () => {
    signIn(admin);
    http.expectOne(url).flush({ code: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
    http.expectOne(meUrl).flush({ user: { ...admin, role: 'user' } });
    fixture.detectChanges();
    expect(shown('forbidden')).not.toBeNull();
  });

  it('offers a retry when loading fails', () => {
    signIn(admin);
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    shown('load-error')?.querySelector('button')?.click();
    http.expectOne(url).flush({ quizzes: [] });
    fixture.detectChanges();
    expect(shown('empty')).not.toBeNull();
  });
});
