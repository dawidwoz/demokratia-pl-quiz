import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { watchStorageWrites } from '../../../testing/storage-watch';
import { AuthState } from '../auth-state';
import { AuthUser } from '../auth.models';
import { Account } from './account';

const URL = `${environment.apiBaseUrl}/auth/delete-account`;
const ME = `${environment.apiBaseUrl}/auth/me`;
const jan: AuthUser = { id: 3, email: 'jan@example.com', role: 'user' };
const ewa: AuthUser = { id: 4, email: 'ewa@example.com', role: 'user' };

describe('Account', () => {
  let fixture: ComponentFixture<Account>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;

  const password = () => el.querySelector<HTMLInputElement>('#account-password');
  const button = () => el.querySelector<HTMLButtonElement>('button[type="submit"]');
  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
  const submit = (value = 'correct horse battery') => {
    const input = password();
    if (!input) throw new Error('no password field');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const refuse = (status: number, code: string) => {
    http.expectOne(URL).flush({ status: 'error', code }, { status, statusText: 'x' });
    fixture.detectChanges();
  };
  const answerMe = (user: AuthUser | null) => {
    http.expectOne(ME).flush({ user });
    fixture.detectChanges();
  };

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [Account],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    auth.user.set(jan);
    auth.ready.set(true);
    fixture = TestBed.createComponent(Account);
    el = fixture.nativeElement;
    document.body.append(el); // focus only works in the document
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    el.remove();
    expect(storage.writes()).toBe(0);
    storage.restore();
  });

  it('shows the account, what deleting means, and a field for the current password', () => {
    expect(text('account-email')).toBe('jan@example.com');
    expect(el.textContent).toContain('wszystkie zapisane wyniki');
    expect(el.textContent).toContain('nie można cofnąć');
    expect(el.textContent).toContain('31 dni');
    expect(password()?.autocomplete).toBe('current-password');
    expect(el.querySelector('a[href="/zapomniane-haslo"]')).not.toBeNull();
  });

  it('waits until it is known who is signed in, then asks an anonymous visitor to log in', () => {
    auth.user.set(null);
    auth.ready.set(false);
    fixture.detectChanges();
    expect(el.textContent).toContain('Wczytywanie');
    auth.ready.set(true);
    fixture.detectChanges();
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('a[href="/logowanie"]')).not.toBeNull();
  });

  it('sends nothing without a password', () => {
    submit('');
    expect(el.querySelector('.field-error')?.textContent).toContain('Podaj hasło');
  });

  it('deletes the shown account, confirms it and moves the focus to the new heading', () => {
    submit();
    expect(button()?.disabled).toBe(true);
    expect(button()?.textContent).toContain('Usuwanie…');
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ password: 'correct horse battery' });
    expect(req.request.headers.get('X-Quiz-User')).toBe('3');
    req.flush({ status: 'ok' });
    fixture.detectChanges();

    expect(auth.user()).toBeNull();
    expect(el.querySelector('h1')?.textContent).toBe('Konto zostało usunięte');
    expect(document.activeElement).toBe(el.querySelector('h1'));
    expect(el.querySelector('form')).toBeNull();
    expect(text('login-required')).toBe('');
    expect(el.querySelector('a[href="/"]')).not.toBeNull();
  });

  it('keeps waiting for the answer when the session is reported as ended meanwhile', () => {
    submit();
    auth.recheck();
    answerMe(null);
    expect(el.querySelector('form')).not.toBeNull();
    expect(text('login-required')).toBe('');
    http.expectOne(URL).flush({ status: 'ok' });
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toBe('Konto zostało usunięte');
  });

  it('does not send a second request while one is running', () => {
    submit();
    submit();
    refuse(403, 'wrong_password'); // expectOne fails if there were two
  });

  it('a wrong password is cleared and the field gets the focus', () => {
    submit('nope');
    refuse(403, 'wrong_password');
    expect(text('form-error')).toContain('Nieprawidłowe hasło');
    expect(password()?.value).toBe('');
    expect(document.activeElement).toBe(password());
    expect(el.querySelector('.field-error')).toBeNull();
    expect(button()?.disabled).toBe(false);
    expect(auth.user()).toEqual(jan);
  });

  it('explains the attempt limit and the last admin, and keeps the form', () => {
    submit();
    refuse(429, 'rate_limited');
    expect(text('form-error')).toContain('Zbyt wiele prób');
    submit();
    refuse(409, 'last_admin');
    expect(text('form-error')).toContain('jedyne konto administratora');
    expect(password()?.value).toBe('');
  });

  it('says the account was NOT deleted when another one is signed in, and shows that one', () => {
    submit();
    refuse(409, 'account_changed');
    answerMe(ewa);
    expect(text('account-notice')).toContain('Konto nie zostało usunięte');
    expect(text('account-email')).toBe('ewa@example.com');
    expect(password()?.value).toBe('');
  });

  it('an ended session leads to logging in again', () => {
    submit();
    refuse(401, 'unauthenticated');
    answerMe(null);
    expect(text('account-notice')).toContain('Sesja wygasła');
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('a[href="/logowanie"]')).not.toBeNull();
  });

  it('after a lost answer it does not claim anything, and checks the session', () => {
    submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    fixture.detectChanges();
    answerMe(jan);
    expect(text('account-notice')).toContain('Nie udało się potwierdzić');
    expect(text('account-notice')).not.toContain('Jeśli nie możesz');
    expect(el.querySelector('form')).not.toBeNull();

    submit();
    refuse(503, 'unavailable');
    answerMe(null);
    expect(text('account-notice')).toContain('Jeśli nie możesz się już zalogować');
    expect(el.querySelector('form')).toBeNull();
  });

  it('a retry refused with 401 after a lost answer still says the account may be gone', () => {
    submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    http.expectOne(ME).error(new ProgressEvent('error')); // still offline: the page keeps the form
    fixture.detectChanges();
    submit();
    refuse(401, 'unauthenticated');
    answerMe(null);
    expect(text('account-notice')).toContain('Nie udało się potwierdzić');
    expect(text('account-notice')).toContain('Jeśli nie możesz się już zalogować');
    expect(text('account-notice')).not.toContain('Sesja wygasła');
    expect(el.querySelector('a[href="/logowanie"]')).not.toBeNull();
  });

  it('a clear refusal after a lost answer settles it: the account still exists', () => {
    submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    answerMe(jan);
    submit('nope');
    refuse(403, 'wrong_password');
    submit();
    refuse(401, 'unauthenticated');
    answerMe(null);
    expect(text('account-notice')).toContain('Sesja wygasła');
    expect(text('account-notice')).not.toContain('Jeśli nie możesz');
  });

  it('a lost answer about one account says nothing about the next one', () => {
    submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    answerMe(ewa);
    submit();
    refuse(401, 'unauthenticated');
    answerMe(null);
    expect(text('account-notice')).toContain('Sesja wygasła');
    expect(text('account-notice')).not.toContain('Jeśli nie możesz');
  });

  it('a change to another user clears the typed password and the last error', () => {
    submit('nope');
    refuse(403, 'wrong_password');
    const input = password()!;
    input.value = 'half typed';
    input.dispatchEvent(new Event('input'));
    auth.user.set(ewa);
    fixture.detectChanges();
    expect(password()?.value).toBe('');
    expect(text('form-error')).toBe('');
    submit();
    const req = http.expectOne(URL);
    expect(req.request.headers.get('X-Quiz-User')).toBe('4');
    req.flush({ status: 'ok' });
  });

  it('a deletion finishing after the visitor left the page still signs them out', () => {
    submit();
    fixture.destroy();
    http.expectOne(URL).flush({ status: 'ok' });
    expect(auth.user()).toBeNull();
  });
});
