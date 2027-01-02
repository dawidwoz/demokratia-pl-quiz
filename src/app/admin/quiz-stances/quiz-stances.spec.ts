import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { watchStorageWrites } from '../../../testing/storage-watch';
import { AuthState } from '../../auth/auth-state';
import { AuthUser } from '../../auth/auth.models';
import { Answer } from '../../quiz.models';
import { AdminPosition, AdminPositionsResponse, AdminQuiz } from '../admin.models';
import { QuizStances } from './quiz-stances';

const url = `${environment.apiBaseUrl}/admin/quizzes/7/positions`;
const saveUrl = (questionId: number) =>
  `${environment.apiBaseUrl}/admin/quizzes/7/questions/${questionId}/positions`;
const meUrl = `${environment.apiBaseUrl}/auth/me`;
const admin: AuthUser = { id: 3, email: 'admin@example.com', role: 'admin' };

const position = (questionId: number, partyId: number, stance: Answer): AdminPosition => ({
  questionId,
  partyId,
  stance,
  justification: `Powód ${partyId}`,
  source: { label: `Druk ${partyId}`, url: null, date: '2026-02-03' },
});

/** Question 11 has stances of Alfa and Gamma, 12 has none. */
const stored = (
  quiz: Partial<AdminQuiz> = {},
  rest: Partial<AdminPositionsResponse> = {},
): AdminPositionsResponse => ({
  quiz: {
    id: 7,
    title: 'Sejm',
    description: '',
    published: false,
    version: 4,
    updatedAt: '2026-12-28T10:00:00.000Z',
    partyIds: [1, 2, 3],
    questions: [11, 12].map((id) => ({
      id,
      text: `Pytanie ${id}?`,
      weight: 2,
      source: { label: `Głosowanie ${id}`, url: 'https://sejm.gov.pl/', date: '2026-01-02' },
      stanceCount: 0,
    })),
    problems: [],
    ...quiz,
  },
  parties: [
    { id: 1, name: 'Alfa' },
    { id: 2, name: 'Beta' },
    { id: 3, name: 'Gamma' },
  ],
  positions: [position(11, 1, 'za'), position(11, 3, 'przeciw')],
  ...rest,
});

describe('QuizStances', () => {
  let fixture: ComponentFixture<QuizStances>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;

  const find = <T extends HTMLElement>(selector: string, root: ParentNode = el): T => {
    const target = root.querySelector<T>(selector);
    if (!target) throw new Error(`no element for ${selector}`);
    return target;
  };
  const shown = (testId: string, root: ParentNode = el) =>
    root.querySelector(`[data-testid="${testId}"]`);
  const textOf = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const questions = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="question"]'));
  const counts = () => questions().map((item) => textOf(item.querySelector('.meta')));
  const action = (name: string, root: ParentNode = el) => {
    find(`[data-action="${name}"]`, root).click();
    fixture.detectChanges();
  };
  const open = (index: number) => action('toggle', questions()[index]);
  const input = (partyId: number, name: string) =>
    find<HTMLInputElement>(`#party-${partyId}-${name}`);
  const type = (partyId: number, name: string, value: string) => {
    const target = input(partyId, name);
    target.value = value;
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const choose = (partyId: number, label: string) => {
    const select = find<HTMLSelectElement>(`#party-${partyId}-stance`);
    select.selectedIndex = Array.from(select.options).findIndex((item) => item.text === label);
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const chosen = (partyId: number) =>
    find<HTMLSelectElement>(`#party-${partyId}-stance`).selectedOptions[0].text;

  function create(data: AdminPositionsResponse | null = stored(), id = '7') {
    fixture = TestBed.createComponent(QuizStances);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    document.body.append(el); // so that elements can take the focus
    fixture.detectChanges();
    if (data) load(data);
  }
  function load(data: AdminPositionsResponse) {
    http.expectOne({ method: 'GET', url }).flush(data);
    fixture.detectChanges();
  }
  /** Presses "save" and returns the request it sent. */
  function save(questionId = 11) {
    action('save');
    return http.expectOne({ method: 'POST', url: saveUrl(questionId) });
  }
  function fail(request: ReturnType<typeof save>, status: number, body: object) {
    request.flush({ status: 'error', ...body }, { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [QuizStances],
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

  // ------------------------------------------------------ access and loading

  it('loads nothing for visitors, ordinary users and impossible addresses', () => {
    auth.user.set(null);
    create(null);
    expect(shown('login-required')).not.toBeNull();
    auth.user.set({ ...admin, role: 'user' });
    fixture.detectChanges();
    expect(shown('forbidden')).not.toBeNull();
    fixture.destroy();
    auth.user.set(admin);
    create(null, 'abc');
    expect(shown('not-found')).not.toBeNull();
  });

  it('offers a retry after a failure, and says when the quiz is gone', () => {
    create(null);
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    find('[data-testid="load-error"] button').click();
    http.expectOne(url).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(shown('not-found')).not.toBeNull();
  });

  it('points to the editor when there are no questions or no parties', () => {
    for (const data of [stored({ questions: [] }), stored({}, { parties: [], positions: [] })]) {
      create(data);
      expect(find('[data-testid="empty"] a').getAttribute('href')).toBe('/admin/quizy/7');
      expect(questions()).toEqual([]);
      fixture.destroy();
    }
  });

  // ---------------------------------------------------------- what it shows

  it('counts the stances of each question and opens one question at a time', () => {
    create();
    expect(counts()).toEqual(['Pytanie 1 · Stanowiska: 2 z 3', 'Pytanie 2 · Stanowiska: 0 z 3']);
    expect(shown('party')).toBeNull();
    open(0);
    expect(textOf(shown('question-source'))).toBe('Źródło pytania: Głosowanie 11 (02.01.2026)');
    expect(shown('rule-hint')?.textContent).toContain('ponad połowa całego klubu');
    expect(Array.from(el.querySelectorAll('legend'), textOf)).toEqual(['Alfa', 'Beta', 'Gamma']);
    expect([1, 2, 3].map(chosen)).toEqual(['Za', 'Brak stanowiska', 'Przeciw']);
    expect(input(3, 'justification').value).toBe('Powód 3');
    expect(input(3, 'date').value).toBe('03/02/2026');
    open(1);
    expect(shown('party', questions()[0])).toBeNull();
    expect([1, 2, 3].map(chosen)).toEqual(Array(3).fill('Brak stanowiska'));
    open(1);
    expect(shown('party')).toBeNull();
  });

  it('starts the source of a new stance with that of the question', () => {
    create();
    open(0);
    expect(el.querySelector('#party-2-justification')).toBeNull();
    choose(2, 'Wstrzymuję się');
    expect(['justification', 'label', 'url', 'date'].map((name) => input(2, name).value)).toEqual([
      '',
      'Głosowanie 11',
      'https://sejm.gov.pl/',
      '02/01/2026',
    ]);
  });

  it('says that changes are visible at once only in a published quiz', () => {
    create();
    expect(shown('published-note')).toBeNull();
    fixture.destroy();
    create(stored({ published: true }));
    expect(shown('published-note')).not.toBeNull();
  });

  // --------------------------------------------------------------- leaving

  it('asks before another question, or closing this one, would drop changes', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    create();
    open(0);
    open(0);
    open(0);
    expect(confirm).not.toHaveBeenCalled();
    type(1, 'justification', 'Nowy');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    open(1);
    open(0);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(input(1, 'justification').value).toBe('Nowy');
    confirm.mockReturnValue(true);
    open(1);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    open(0);
    expect(input(1, 'justification').value).toBe('Powód 1');
  });

  // ---------------------------------------------------------------- saving

  it('sends every stance of the question, and by name the ones to delete', () => {
    create();
    open(0);
    expect(shown('removal-warning')).toBeNull();
    choose(1, 'Brak stanowiska');
    expect(shown('removal-warning', find('#party-1'))).not.toBeNull();
    choose(2, 'Za');
    type(2, 'justification', '  Bo tak  ');
    type(2, 'url', ' ');
    type(2, 'date', '5.1.2026');
    const { request } = save();
    expect(request.headers.get('X-Quiz-User')).toBe('3');
    const { questionId, ...gamma } = position(11, 3, 'przeciw');
    expect(questionId).toBe(11);
    expect(request.body).toEqual({
      version: 4,
      positions: [
        {
          partyId: 2,
          stance: 'za',
          justification: 'Bo tak',
          source: { label: 'Głosowanie 11', url: null, date: '2026-01-05' },
        },
        gamma,
      ],
      removedPartyIds: [1],
    });
  });

  it('takes the count, the form and the version of the next save from the answer', () => {
    create(stored({ published: true }));
    open(0);
    choose(1, 'Brak stanowiska');
    save().flush(
      stored({ published: true, version: 5 }, { positions: [position(11, 3, 'wstrzymuje')] }),
    );
    fixture.detectChanges();
    expect(counts()[0]).toBe('Pytanie 1 · Stanowiska: 1 z 3');
    expect([1, 3].map(chosen)).toEqual(['Brak stanowiska', 'Wstrzymuję się']);
    expect(shown('removal-warning')).toBeNull();
    expect(textOf(shown('save-status'))).toBe('Zapisano. Zmiany są już widoczne na stronie.');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    expect(save().request.body).toMatchObject({ version: 5, removedPartyIds: [] });
  });

  it('ignores a second save and other questions while one save runs', () => {
    create();
    open(0);
    const request = save();
    action('save');
    open(1);
    expect(shown('party', questions()[0])).not.toBeNull();
    http.expectNone(saveUrl(11));
    request.flush(stored());
  });

  it('sends nothing while a shown field is wrong, and does not check hidden ones', async () => {
    create();
    open(0);
    type(1, 'justification', ' ');
    choose(1, 'Brak stanowiska'); // the empty justification is hidden now
    choose(2, 'Za');
    type(2, 'date', '31/02/2026');
    action('save');
    await fixture.whenStable();
    expect(textOf(find('#party-2-justification-error'))).toBe('Wypełnij to pole.');
    expect(textOf(find('#party-2-date-error'))).toContain('Podaj istniejącą datę');
    expect(document.activeElement).toBe(input(2, 'justification'));
    type(2, 'justification', 'Powód');
    type(2, 'date', '28/02/2026');
    expect(save().request.body.removedPartyIds).toEqual([1]);
  });

  it('puts a server error on the right party when an earlier one has no stance', async () => {
    create();
    open(0);
    choose(1, 'Brak stanowiska');
    fail(save(), 422, {
      code: 'invalid_quiz',
      errors: [{ path: 'positions.0.source.date', reason: 'future_date' }],
    });
    await fixture.whenStable();
    expect(textOf(find('#party-3-date-error'))).toContain('z przyszłości');
    expect(document.activeElement).toBe(input(3, 'date'));
    save().flush(stored()); // the same value may be sent again
  });

  // -------------------------------------------------------------- refusals

  it('names what would be left without a stance, and keeps the changes', () => {
    create(stored({ published: true }));
    open(0);
    choose(1, 'Brak stanowiska');
    fail(save(), 422, {
      code: 'last_stance',
      problems: [
        { code: 'question_without_stance', questionId: 11 },
        { code: 'party_without_stance', partyId: 1 },
      ],
    });
    expect(Array.from(el.querySelectorAll('[data-testid="save-error"] li'), textOf)).toEqual([
      'Pytanie 1 („Pytanie 11?”) nie ma stanowiska żadnej partii z quizu.',
      'Partia Alfa nie ma stanowiska w żadnym pytaniu.',
    ]);
    expect(chosen(1)).toBe('Brak stanowiska');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it('keeps the changes when the quiz was changed elsewhere, and reloads on request', async () => {
    create();
    open(0);
    type(1, 'justification', 'Nowy');
    fail(save(), 409, { code: 'quiz_changed' });
    expect(input(1, 'justification').value).toBe('Nowy');
    action('discard');
    load(stored({ version: 9 }));
    await fixture.whenStable();
    expect(input(1, 'justification').value).toBe('Powód 1');
    expect(document.activeElement).toBe(find('[data-action="toggle"]', questions()[0]));
    expect(save().request.body.version).toBe(9);
  });

  it('keeps the page open when the session ends, and saves after a new login', () => {
    create();
    open(0);
    type(1, 'justification', 'Nowy');
    auth.user.set(null);
    fixture.detectChanges();
    fail(save(), 401, { code: 'unauthenticated' });
    expect(find('[data-testid="save-error"] a').getAttribute('href')).toBe('/logowanie');
    expect(input(1, 'justification').value).toBe('Nowy');
    const request = save();
    expect(request.request.headers.get('X-Quiz-User')).toBe('3');
    request.flush(stored());
    http.expectOne(meUrl).flush({ user: admin });
  });
});
