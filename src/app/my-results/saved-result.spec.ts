import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { watchStorageWrites } from '../../testing/storage-watch';
import { AuthState } from '../auth/auth-state';
import { AuthUser } from '../auth/auth.models';
import { SavedResult } from '../quiz.models';
import { ResultImageSaver } from '../ui/result-image/result-image-saver';
import { SavedResultPage } from './saved-result';

const saved: SavedResult = {
  id: 7,
  quizId: 101,
  quizTitle: 'Sejm X kadencji',
  savedAt: '2026-11-29T10:00:00.000Z',
  answered: 12,
  total: 20,
  parties: [
    { id: 1, name: 'Alfa', percent: 75, counted: 12 },
    { id: 2, name: 'Beta', percent: null, counted: 0 },
  ],
};

const jan: AuthUser = { id: 3, email: 'jan@example.com', role: 'user' };

describe('SavedResultPage', () => {
  let fixture: ComponentFixture<SavedResultPage>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;
  const url = (id: number) => `${environment.apiBaseUrl}/results/${id}`;

  const click = (selector: string) => {
    const target = el.querySelector<HTMLElement>(selector);
    if (!target) throw new Error(`no element for ${selector}`);
    target.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [SavedResultPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    auth.user.set(jan);
    auth.ready.set(true);
    fixture = TestBed.createComponent(SavedResultPage);
    el = fixture.nativeElement;
    fixture.componentRef.setInput('id', '7');
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    expect(storage.writes()).toBe(0);
    storage.restore();
  });

  it('shows every party with its percent or "brak danych" and what it is based on', () => {
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Sejm X kadencji');
    expect(el.textContent).toContain('29.11.2026');
    const parties = Array.from(el.querySelectorAll('[data-testid="party"]'));
    expect(parties).toHaveLength(2);
    expect(parties[0].textContent).toContain('75%');
    expect(parties[0].textContent).toContain('na podstawie 12 z 12 pytań');
    expect(parties[1].textContent).toContain('brak danych');
    expect(parties[1].textContent).toContain('Partia nie miała stanowiska');
    expect(el.querySelector('.lead')?.textContent).toMatch(/Twoje odpowiedzi:\s+12 z 20 pytań/);
    expect(el.querySelector('[data-testid="snapshot-note"]')?.textContent).toContain(
      'Twoich odpowiedzi nie przechowujemy',
    );
  });

  it('exports the saved result with the date it was saved', async () => {
    const saver = TestBed.inject(ResultImageSaver);
    const create = vi.spyOn(saver, 'create').mockResolvedValue(new Blob(['png']));
    const download = vi.spyOn(saver, 'download').mockReturnValue();
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    click('[data-action="export-image"]');
    await fixture.whenStable();
    const content = create.mock.calls[0][0];
    expect(content.title).toBe('Sejm X kadencji');
    expect(content.date).toBe('Wynik zapisany 29.11.2026');
    expect(content.answers).toBe('Twoje odpowiedzi: 12 z 20 pytań');
    expect(content.parties.map((party) => party.value)).toEqual(['75%', 'brak danych']);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('says the result was not found on 404, with a way back', () => {
    http.expectOne(url(7)).flush({ status: 'not_found' }, { status: 404, statusText: 'NF' });
    fixture.detectChanges();
    const notice = el.querySelector('[data-testid="not-found"]');
    expect(notice?.textContent).toContain('Nie znaleziono wyniku');
    expect(notice?.querySelector('a[href="/moje-wyniki"]')).not.toBeNull();
  });

  it('asks the visitor to log in on 401', () => {
    http.expectOne(url(7)).flush({}, { status: 401, statusText: 'Unauthorized' });
    http.expectOne(`${environment.apiBaseUrl}/auth/me`).flush({ user: null });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="login-required"]')).not.toBeNull();
  });

  it('reloads when only the route id changes', () => {
    http.expectOne(url(7)).flush({ result: saved });
    fixture.componentRef.setInput('id', '8');
    fixture.detectChanges();
    http.expectOne(url(8)).flush({ result: { ...saved, id: 8, quizTitle: 'Inny quiz' } });
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Inny quiz');
  });

  it('deletes after confirmation and goes back to the list', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    click('[data-action="delete"]');
    http.expectNone(url(7));
    click('[data-action="confirm-delete"]');
    const request = http.expectOne({ method: 'DELETE', url: url(7) });
    expect(request.request.headers.get('X-Quiz-User')).toBe('3');
    expect(el.querySelector<HTMLButtonElement>('[data-action="cancel-delete"]')?.disabled).toBe(
      true,
    );
    request.flush({ status: 'ok' });
    expect(navigate).toHaveBeenCalledWith('/moje-wyniki');
  });

  it('clears the result as soon as nobody is signed in', () => {
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    auth.user.set(null);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="party"]')).toHaveLength(0);
    expect(el.querySelector('[data-testid="login-required"]')).not.toBeNull();
    expect(el.querySelector('[data-action="export-image"]')).toBeNull();
  });

  it('says the result was NOT deleted when another account turned out to be signed in', () => {
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    click('[data-action="delete"]');
    click('[data-action="confirm-delete"]');
    http
      .expectOne(url(7))
      .flush({ status: 'error', code: 'account_changed' }, { status: 409, statusText: 'Conflict' });
    http
      .expectOne(`${environment.apiBaseUrl}/auth/me`)
      .flush({ user: { id: 4, email: 'ewa@example.com', role: 'user' } });
    fixture.detectChanges();
    http.expectOne(url(7)).flush({ status: 'not_found' }, { status: 404, statusText: 'NF' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="account-changed"]')?.textContent).toContain(
      'Wynik nie został usunięty',
    );
    expect(el.querySelectorAll('[data-testid="party"]')).toHaveLength(0);
  });

  it('keeps the result and shows an error when deleting fails', () => {
    http.expectOne(url(7)).flush({ result: saved });
    fixture.detectChanges();
    click('[data-action="delete"]');
    click('[data-action="confirm-delete"]');
    http.expectOne(url(7)).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="delete-error"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="party"]')).toHaveLength(2);
  });
});
