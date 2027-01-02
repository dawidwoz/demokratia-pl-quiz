import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../environments/environment';
import { App } from './app';
import { AuthState } from './auth/auth-state';

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('should create the app', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('shows no account links until the API has said who is signed in', () => {
    expect(el.querySelector('.account')).toBeNull();
    expect(el.querySelector('.brand')?.textContent).toContain('Z kim mi po drodze');
  });

  it('shows the logo next to the name, and only the name is read out', () => {
    const brand = el.querySelector('a.brand');
    expect(brand?.getAttribute('href')).toBe('/');
    expect(brand?.querySelector('app-logo svg')).not.toBeNull();
    const read = Array.from(brand?.children ?? []).filter((part) => !part.closest('[aria-hidden]'));
    expect(read.map((part) => part.textContent)).toEqual(['Z kim mi po drodze']);
  });

  it('offers sign-in and sign-up to an anonymous visitor', () => {
    auth.ready.set(true);
    fixture.detectChanges();
    const links = Array.from(el.querySelectorAll('.account a')).map((a) => [
      a.getAttribute('href'),
      a.textContent?.trim(),
    ]);
    expect(links).toEqual([
      ['/logowanie', 'Zaloguj się'],
      ['/rejestracja', 'Załóż konto'],
    ]);
    expect(el.querySelector('[data-action="logout"]')).toBeNull();
  });

  it('shows "Moje wyniki", the email as a link to the account and a logout button when signed in, and no sign-in links', () => {
    auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
    auth.ready.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="user-email"]')?.textContent).toContain(
      'jan@example.com',
    );
    expect(el.querySelector('[data-action="logout"]')?.textContent).toContain('Wyloguj');
    const links = Array.from(el.querySelectorAll('.account a')).map((a) => [
      a.getAttribute('href'),
      a.textContent?.trim(),
    ]);
    expect(links).toEqual([
      ['/moje-wyniki', 'Moje wyniki'],
      ['/konto', 'jan@example.com'],
    ]);
    expect(el.querySelector('a[href="/konto"]')?.getAttribute('aria-label')).toBe(
      'Twoje konto: jan@example.com',
    );
  });

  it('offers the admin panel to an admin only', () => {
    const link = () => el.querySelector('[data-testid="admin-link"]');
    auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
    auth.ready.set(true);
    fixture.detectChanges();
    expect(link()).toBeNull();
    auth.user.set({ id: 3, email: 'jan@example.com', role: 'admin' });
    fixture.detectChanges();
    expect(link()?.getAttribute('href')).toBe('/admin/quizy');
  });

  it('does not offer "Moje wyniki" to an anonymous visitor', () => {
    auth.ready.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="my-results-link"]')).toBeNull();
  });

  it('logs out through the API, clears the user and goes to the quiz list', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
    auth.ready.set(true);
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-action="logout"]')?.click();
    http.expectOne(`${environment.apiBaseUrl}/auth/logout`).flush({ status: 'ok' });
    fixture.detectChanges();
    expect(auth.user()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/');
    expect(el.querySelector('.account a')).not.toBeNull();
  });

  it('asks the API again when logout fails, instead of assuming', () => {
    auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
    auth.ready.set(true);
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-action="logout"]')?.click();
    http
      .expectOne(`${environment.apiBaseUrl}/auth/logout`)
      .flush({}, { status: 503, statusText: 'Unavailable' });
    http
      .expectOne(`${environment.apiBaseUrl}/auth/me`)
      .flush({ user: { id: 3, email: 'jan@example.com', role: 'user' } });
    expect(auth.user()).toEqual({ id: 3, email: 'jan@example.com', role: 'user' });
  });

  it('asks who is signed in when a signed-in visitor comes back to the tab, once at a time', () => {
    const meUrl = `${environment.apiBaseUrl}/auth/me`;
    window.dispatchEvent(new Event('focus'));
    http.expectNone(meUrl); // anonymous visitors cause no request

    auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
    auth.ready.set(true);
    fixture.detectChanges();
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    http.expectOne(meUrl).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(auth.user()?.id).toBe(3); // a failed check is not a logout

    window.dispatchEvent(new Event('focus'));
    http.expectOne(meUrl).flush({ user: { id: 4, email: 'ewa@example.com', role: 'user' } });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="user-email"]')?.textContent).toContain('ewa@');
  });

  it('changes the theme with one button that says what is set and what comes next', () => {
    const button = el.querySelector<HTMLButtonElement>('[data-action="theme"]')!;
    const status = el.querySelector('header [role="status"]');
    expect(button.closest('nav')).toBeNull(); // there for everyone, before the API answers
    expect(status?.textContent).toBe('');
    const seen = [button.getAttribute('aria-label')];
    const announced: (string | null | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      button.click();
      fixture.detectChanges();
      seen.push(button.getAttribute('aria-label'));
      expect(button.title).toBe(seen.at(-1));
      announced.push(status?.textContent);
    }
    expect(seen).toEqual([
      'Motyw: systemowy. Zmień na jasny',
      'Motyw: jasny. Zmień na ciemny',
      'Motyw: ciemny. Zmień na systemowy',
      'Motyw: systemowy. Zmień na jasny',
    ]);
    expect(announced).toEqual(['Motyw: jasny', 'Motyw: ciemny', 'Motyw: systemowy']);
  });

  it('links to the Regulamin and the Polityka Prywatności in the footer', () => {
    const hrefs = Array.from(el.querySelectorAll('.site-footer a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/regulamin', '/polityka-prywatnosci']);
  });
});
