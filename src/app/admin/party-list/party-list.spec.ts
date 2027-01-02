import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { watchStorageWrites } from '../../../testing/storage-watch';
import { AuthState } from '../../auth/auth-state';
import { AuthUser } from '../../auth/auth.models';
import { PartyList } from './party-list';

const url = `${environment.apiBaseUrl}/admin/parties`;
const meUrl = `${environment.apiBaseUrl}/auth/me`;
const admin: AuthUser = { id: 3, email: 'admin@example.com', role: 'admin' };

describe('PartyList', () => {
  let fixture: ComponentFixture<PartyList>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;

  const find = <T extends HTMLElement>(selector: string): T => {
    const target = el.querySelector<T>(selector);
    if (!target) throw new Error(`no element for ${selector}`);
    return target;
  };
  const shown = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);
  const names = () => Array.from(el.querySelectorAll('.name'), (item) => item.textContent);
  const click = (selector: string) => {
    find(selector).click();
    fixture.detectChanges();
  };
  const type = (selector: string, value: string) => {
    const input = find<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const startRename = (id: number) => click(`#party-${id} [data-action="rename"]`);
  const unsaved = () => fixture.componentInstance.hasUnsavedChanges();

  function create(loaded = true) {
    fixture = TestBed.createComponent(PartyList);
    el = fixture.nativeElement;
    document.body.append(el); // so that elements can take the focus
    fixture.detectChanges();
    if (!loaded) return;
    http.expectOne({ method: 'GET', url }).flush({
      parties: [
        { id: 1, name: 'Alfa' },
        { id: 2, name: 'Beta' },
      ],
    });
    fixture.detectChanges();
  }
  /** Presses the button and returns the request it sent. */
  function send(action: 'add' | 'save-name', path = '') {
    click(`[data-action="${action}"]`);
    return http.expectOne({ method: 'POST', url: url + path });
  }
  function fail(request: ReturnType<typeof send>, status: number, body: object) {
    request.flush({ status: 'error', ...body }, { status, statusText: 'Error' });
    fixture.detectChanges();
  }
  const duplicate = { code: 'invalid_party', errors: [{ path: 'name', reason: 'duplicate' }] };

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [PartyList],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthState);
    auth.user.set(admin);
    auth.ready.set(true);
  });

  afterEach(() => {
    http.verify();
    expect(storage.writes()).toBe(0);
    storage.restore();
    vi.restoreAllMocks();
  });

  it('loads nothing for visitors and ordinary users, and offers a retry after a failure', () => {
    auth.user.set(null);
    create(false);
    expect(shown('login-required')).not.toBeNull();
    auth.user.set({ ...admin, role: 'user' });
    fixture.detectChanges();
    expect(shown('forbidden')).not.toBeNull();
    auth.user.set(admin);
    fixture.detectChanges();
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    click('[data-testid="load-error"] button');
    http.expectOne(url).flush({ parties: [] });
    fixture.detectChanges();
    expect(shown('empty')).not.toBeNull();
  });

  it('lists the parties and offers no way to delete one', () => {
    create();
    expect(names()).toEqual(['Alfa', 'Beta']);
    const actions = Array.from(el.querySelectorAll('[data-action]'), (item) =>
      item.getAttribute('data-action'),
    );
    expect(actions).toEqual(['add', 'rename', 'rename']);
  });

  it('adds a party and is ready for the next one', async () => {
    create();
    type('#new-party', '  Gamma ');
    expect(unsaved()).toBe(true);
    const { request, flush } = bound(send('add'));
    expect(request.body).toEqual({ name: 'Gamma' });
    expect(request.headers.get('X-Quiz-User')).toBe('3');
    click('[data-action="add"]'); // a second press sends nothing
    flush({ party: { id: 9, name: 'Gamma' } });
    await fixture.whenStable();
    expect(names()).toEqual(['Alfa', 'Beta', 'Gamma']);
    expect(shown('save-status')?.textContent).toContain('Dodano partię Gamma');
    expect(find<HTMLInputElement>('#new-party').value).toBe('');
    expect(el.querySelector('.field-error')).toBeNull();
    expect(document.activeElement).toBe(find('#new-party'));
    expect(unsaved()).toBe(false);
  });

  it('checks the name before sending, and shows a taken one at the field', async () => {
    create();
    click('[data-action="add"]');
    expect(find('#new-party-error').textContent).toBe('Wypełnij to pole.');
    type('#new-party', 'x'.repeat(121));
    expect(find('#new-party-error').textContent).toContain('najwyżej 120');
    type('#new-party', 'alfa');
    fail(send('add'), 422, duplicate);
    await fixture.whenStable();
    expect(find('#new-party-error').textContent).toBe('Partia o takiej nazwie już istnieje.');
    expect(document.activeElement).toBe(find('#new-party'));
    expect(find<HTMLInputElement>('#new-party').value).toBe('alfa');
    type('#new-party', 'alfa 2');
    expect(el.querySelector('#new-party-error')).toBeNull();
  });

  it('asks for a name only after an attempt to add, not when the empty field is left', async () => {
    create();
    const leave = () => {
      find('#new-party').dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    };
    leave();
    expect(el.querySelector('#new-party-error')).toBeNull();
    type('#new-party', 'x'.repeat(121));
    leave();
    expect(find('#new-party-error').textContent).toContain('najwyżej 120');
    type('#new-party', 'Gamma');
    bound(send('add')).flush({ party: { id: 9, name: 'Gamma' } });
    await fixture.whenStable();
    leave();
    expect(el.querySelector('#new-party-error')).toBeNull();
    expect(find('#new-party').getAttribute('aria-invalid')).toBe('false');
  });

  it('moves the focus to the refused name, also when the add field is marked too', async () => {
    create();
    click('[data-action="add"]');
    await fixture.whenStable();
    expect(document.activeElement).toBe(find('#new-party'));
    startRename(2);
    type('#rename-party', 'alfa');
    find('[data-action="save-name"]').focus();
    fail(send('save-name', '/2'), 422, duplicate);
    await fixture.whenStable();
    expect(el.querySelectorAll('[aria-invalid="true"]').length).toBe(2);
    expect(find('#rename-party-error').textContent).toBe('Partia o takiej nazwie już istnieje.');
    expect(document.activeElement).toBe(find('#rename-party'));
  });

  it('renames a party, saying first what that changes', async () => {
    create();
    startRename(2);
    await fixture.whenStable();
    expect(document.activeElement).toBe(find('#rename-party'));
    expect(find('#rename-party-hint').textContent).toContain('Zapisane wyniki zachowają starą');
    expect(unsaved()).toBe(false);
    type('#rename-party', 'Beta+');
    const { request, flush } = bound(send('save-name', '/2'));
    expect(request.body).toEqual({ name: 'Beta+' });
    flush({ party: { id: 2, name: 'Beta+' } });
    await fixture.whenStable();
    expect(names()).toEqual(['Alfa', 'Beta+']);
    expect(document.activeElement).toBe(find('#party-2 [data-action="rename"]'));
  });

  it('renames one party at a time and asks before dropping a changed name', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    create();
    startRename(1);
    startRename(2);
    expect(confirm).not.toHaveBeenCalled();
    expect(names()).toEqual(['Alfa']);
    type('#rename-party', 'Beta+');
    startRename(1);
    expect(confirm).toHaveBeenCalledOnce();
    expect(find<HTMLInputElement>('#rename-party').value).toBe('Beta+');
    click('[data-action="cancel-rename"]');
    expect(names()).toEqual(['Alfa', 'Beta']);
    expect(unsaved()).toBe(false);
  });

  it('keeps the name after every refusal and never talks about a quiz that is gone', () => {
    create();
    startRename(2);
    type('#rename-party', 'Beta+');
    fail(send('save-name', '/2'), 404, { code: 'not_found' });
    expect(shown('save-error')?.textContent).toContain('Tej partii już nie ma');
    fail(send('save-name', '/2'), 503, {});
    expect(shown('save-error')?.textContent).toContain('Nie wiadomo, czy nazwa została zapisana');
    auth.user.set(null);
    fixture.detectChanges();
    fail(send('save-name', '/2'), 401, { code: 'unauthenticated' });
    expect(find('[data-testid="save-error"] a').getAttribute('href')).toBe('/logowanie');
    expect(find<HTMLInputElement>('#rename-party').value).toBe('Beta+');
    send('save-name', '/2').flush({ party: { id: 2, name: 'Beta+' } });
    http.expectOne(meUrl).flush({ user: admin });
  });

  /** The request, and an answer after which the page is shown again. */
  function bound(sent: ReturnType<typeof send>) {
    const flush = (body: object) => {
      sent.flush(body);
      fixture.detectChanges();
    };
    return { request: sent.request, flush };
  }
});
