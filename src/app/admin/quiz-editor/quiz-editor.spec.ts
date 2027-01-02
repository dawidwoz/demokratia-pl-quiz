import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { watchStorageWrites } from '../../../testing/storage-watch';
import { AuthState } from '../../auth/auth-state';
import { AuthUser } from '../../auth/auth.models';
import { AdminQuiz } from '../admin.models';
import { unsavedChangesGuard } from '../unsaved-changes.guard';
import { QuizEditor } from './quiz-editor';

const base = `${environment.apiBaseUrl}/admin`;
const meUrl = `${environment.apiBaseUrl}/auth/me`;
const admin: AuthUser = { id: 3, email: 'admin@example.com', role: 'admin' };
const parties = [
  { id: 1, name: 'Alfa' },
  { id: 2, name: 'Beta' },
  { id: 3, name: 'Gamma' },
];

const stored = (extra: Partial<AdminQuiz> = {}): AdminQuiz => ({
  id: 7,
  title: 'Quiz',
  description: '',
  published: false,
  version: 4,
  updatedAt: '2026-12-28T10:00:00.000Z',
  partyIds: [1, 3],
  questions: [11, 12, 13].map((id) => ({
    id,
    text: `Pytanie ${id}?`,
    weight: 2,
    source: { label: 'Sejm', url: null, date: '2026-01-02' },
    stanceCount: id === 13 ? 0 : 8,
  })),
  problems: [],
  ...extra,
});

describe('QuizEditor', () => {
  let fixture: ComponentFixture<QuizEditor>;
  let http: HttpTestingController;
  let auth: AuthState;
  let el: HTMLElement;
  let storage: ReturnType<typeof watchStorageWrites>;

  const find = <T extends HTMLElement>(selector: string, root: ParentNode = el): T => {
    const target = root.querySelector<T>(selector);
    if (!target) throw new Error(`no element for ${selector}`);
    return target;
  };
  const shown = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);
  const click = (selector: string, root?: ParentNode) => {
    find(selector, root).click();
    fixture.detectChanges();
  };
  const action = (name: string, root?: ParentNode) => click(`[data-action="${name}"]`, root);
  const type = (selector: string, value: string) => {
    const input = find<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const questions = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="question"]'));
  const open = (index: number) => action('toggle', questions()[index]);

  /** `id`: undefined for the "new quiz" page. */
  function create(id?: string) {
    fixture = TestBed.createComponent(QuizEditor);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }
  function load(quiz: AdminQuiz | null = stored()) {
    http.expectOne(`${base}/parties`).flush({ parties });
    if (quiz) http.expectOne({ method: 'GET', url: `${base}/quizzes/${quiz.id}` }).flush({ quiz });
    fixture.detectChanges();
  }
  /** Presses "save" and returns the request it sent. */
  function save(path = 'quizzes/7') {
    action('save');
    return http.expectOne({ method: 'POST', url: `${base}/${path}` });
  }
  function fail(request: ReturnType<typeof save>, status: number, body: object) {
    request.flush({ status: 'error', ...body }, { status, statusText: 'Error' });
    fixture.detectChanges();
  }

  beforeEach(() => {
    storage = watchStorageWrites();
    TestBed.configureTestingModule({
      imports: [QuizEditor],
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
  });

  // ---------------------------------------------------------------- access

  it('loads nothing for visitors and ordinary users, or before it is known who they are', () => {
    auth.ready.set(false);
    create('7');
    http.expectNone(() => true);
    auth.user.set(null);
    auth.ready.set(true);
    fixture.detectChanges();
    expect(shown('login-required')).not.toBeNull();
    auth.user.set({ ...admin, role: 'user' });
    fixture.detectChanges();
    expect(shown('forbidden')).not.toBeNull();
    http.expectNone(() => true);
  });

  it('says so when the quiz does not exist', () => {
    create('7');
    http.expectOne(`${base}/parties`).flush({ parties });
    http.expectOne(`${base}/quizzes/7`).flush({}, { status: 404, statusText: 'NF' });
    fixture.detectChanges();
    expect(shown('not-found')).not.toBeNull();
  });

  // ---------------------------------------------------------------- saving

  it('sends the whole quiz with its version, in the order shown', () => {
    create('7');
    load();
    type('#quiz-title', '  Nowy tytuł ');
    click('.parties label:nth-of-type(2) input');
    open(0);
    type('#question-0-url', 'https://sejm.gov.pl/1');
    action('move-down', questions()[0]);
    const { request } = save();
    expect(request.headers.get('X-Quiz-User')).toBe('3');
    const [first, second, third] = stored().questions.map(({ stanceCount, ...rest }) => rest);
    expect(request.body).toEqual({
      title: 'Nowy tytuł',
      description: null,
      partyIds: [1, 2, 3],
      questions: [
        second,
        { ...first, source: { ...first.source, url: 'https://sejm.gov.pl/1' } },
        third,
      ],
      version: 4,
      removedQuestionIds: [],
    });
  });

  it('uses the stored quiz and its new version for the next save', () => {
    create('7');
    load();
    type('#quiz-title', 'Raz');
    save().flush({ quiz: stored({ title: 'Raz', version: 5 }) });
    fixture.detectChanges();
    expect(shown('save-status')?.textContent).toContain('Zapisano.');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    type('#quiz-title', 'Dwa');
    expect(shown('save-status')?.textContent).toContain('Masz niezapisane zmiany');
    expect(save().request.body.version).toBe(5);
  });

  it('sends one request however often "save" is pressed', () => {
    create('7');
    load();
    const request = save();
    action('save');
    http.expectNone(`${base}/quizzes/7`);
    expect(find<HTMLFieldSetElement>('fieldset.plain').disabled).toBe(true);
    request.flush({ quiz: stored() });
  });

  it('creates a draft with weight 2 by default and opens its own address', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    create();
    load(null);
    type('#quiz-title', 'Nowy');
    action('add-question');
    expect(document.activeElement?.id).toBe('question-0-text');
    type('#question-0-text', 'Czy?');
    type('#question-0-label', 'Sejm');
    type('#question-0-date', '02/01/2026');
    const request = save('quizzes');
    expect(request.request.body).toEqual({
      title: 'Nowy',
      description: null,
      partyIds: [],
      questions: [
        {
          id: null,
          text: 'Czy?',
          weight: 2,
          source: { label: 'Sejm', url: null, date: '2026-01-02' },
        },
      ],
    });
    request.flush({ quiz: stored() });
    expect(navigate).toHaveBeenCalledWith(['/admin/quizy', 7], {
      replaceUrl: true,
      info: 'created',
    });
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });

  // ------------------------------------------------------------- questions

  it('removes a question only after confirmation, and then names it as removed', () => {
    create('7');
    load();
    action('remove', questions()[0]);
    expect(shown('remove-question')?.textContent).toMatch(/stanowiska partii \(8\)/);
    action('cancel-remove');
    expect(questions()).toHaveLength(3);

    action('remove', questions()[0]);
    action('confirm-remove');
    expect(questions()).toHaveLength(2);
    expect(shown('announcement')?.textContent).toContain('Usunięto pytanie 1');
    const { body } = save().request;
    expect(body.removedQuestionIds).toEqual([11]);
    expect(body.questions.map((question: { id: number }) => question.id)).toEqual([12, 13]);
  });

  it('does not name a question that was never stored as removed', () => {
    create('7');
    load();
    action('add-question');
    action('remove', questions()[3]);
    action('confirm-remove');
    const { body } = save().request;
    expect(body.removedQuestionIds).toEqual([]);
    expect(body.questions).toHaveLength(3);
  });

  it('keeps focus on a moved question and announces its new position', () => {
    create('7');
    load();
    action('move-up', questions()[2]);
    expect(questions()[1].textContent).toContain('Pytanie 13?');
    expect(shown('announcement')?.textContent).toContain('na pozycji 2 z 3');
    expect(document.activeElement).toBe(find('[data-action="move-up"]', questions()[1]));
    action('move-up', questions()[1]);
    // Already first: "up" is disabled, so the focus goes to "down" of the same question.
    expect(document.activeElement).toBe(find('[data-action="move-down"]', questions()[0]));
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it('warns about stances when the text of a question that has them changes', () => {
    create('7');
    load();
    open(0);
    open(2);
    expect(shown('text-warning')).toBeNull();
    type('#question-2-text', 'Bez stanowisk?');
    expect(shown('text-warning')).toBeNull();
    type('#question-0-text', 'Inaczej?');
    expect(shown('text-warning')?.textContent).toContain('(8)');
    type('#question-0-text', 'Pytanie 11?');
    expect(shown('text-warning')).toBeNull();
  });

  it('locks the structure of a published quiz, not its content', () => {
    create('7');
    load(stored({ published: true }));
    expect(shown('published-note')).not.toBeNull();
    for (const selector of ['[data-action="add-question"]', '[data-action="remove"]']) {
      expect(find<HTMLButtonElement>(selector).disabled).toBe(true);
    }
    const boxes = Array.from(el.querySelectorAll<HTMLInputElement>('.parties input'));
    expect(boxes.map((box) => [box.disabled, box.checked])).toEqual([
      [true, true],
      [true, false],
      [true, true],
    ]);
    action('move-down', questions()[0]);
    const request = save();
    expect(request.request.body.partyIds).toEqual([1, 3]);
    request.flush({ quiz: stored({ published: true, version: 5 }) });
    fixture.detectChanges();
    expect(shown('save-status')?.textContent).toContain('już widoczne na stronie');
  });

  // ---------------------------------------------------------------- errors

  it('opens and focuses the first wrong field instead of sending an invalid quiz', () => {
    create('7');
    load();
    action('add-question');
    action('toggle', questions()[3]); // closed again
    action('save');
    http.expectNone(`${base}/quizzes/7`);
    expect(shown('save-error')?.textContent).toContain('Popraw zaznaczone pola');
    expect(document.activeElement?.id).toBe('question-3-text');
    expect(find('#question-3-text-error').textContent).toContain('Wypełnij to pole');
  });

  it('checks limits and addresses before sending', () => {
    create('7');
    load();
    type('#quiz-title', 'ż'.repeat(201));
    open(0);
    type('#question-0-url', 'javascript:alert(1)');
    action('save');
    expect(find('#quiz-title-error').textContent).toContain('najwyżej 200 znaków');
    expect(find('#question-0-url-error').textContent).toContain('https://');
  });

  it('shows dates as dd/mm/yyyy whatever the browser language, and refuses days that do not exist', () => {
    create('7');
    load();
    open(0);
    expect(find<HTMLInputElement>('#question-0-date').value).toBe('02/01/2026');
    for (const wrong of ['31/02/2026', '01/13/2026', '2026-01-02', '1/1/26']) {
      type('#question-0-date', wrong);
      action('save');
      expect(find('#question-0-date-error').textContent).toContain('dd/mm/rrrr');
    }
    type('#question-0-date', '31/12/2025');
    expect(save().request.body.questions[0].source.date).toBe('2025-12-31');
  });

  it('shows each server error next to its field, and lets the admin correct and save again', () => {
    create('7');
    load();
    const errors = [
      { path: 'title', reason: 'too_long' },
      { path: 'questions.1.source.date', reason: 'future_date' },
    ];
    fail(save(), 422, { code: 'invalid_quiz', errors });
    expect(find('#quiz-title-error').textContent).toContain('za długi');
    expect(find('#question-1-date-error').textContent).toContain('z przyszłości');
    expect(document.activeElement?.id).toBe('quiz-title');
    type('#question-1-date', '3.1.2026');
    expect(el.querySelector('#question-1-date-error')).toBeNull();
    expect(save().request.body.questions[1].source.date).toBe('2026-01-03');
  });

  it('keeps the form after the session ends, and saves it after a new login elsewhere', () => {
    create('7');
    load();
    type('#quiz-title', 'Długa praca');
    fail(save(), 401, { code: 'unauthenticated' });
    const notice = shown('save-error');
    expect(notice?.textContent).toContain('Sesja wygasła');
    expect(notice?.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe('/logowanie');

    auth.user.set(null); // the header notices on the next focus; the form must not
    fixture.detectChanges();
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Długa praca');
    const retry = save();
    expect(retry.request.body.title).toBe('Długa praca');
    expect(retry.request.headers.get('X-Quiz-User')).toBe('3');
    retry.flush({ quiz: stored({ title: 'Długa praca', version: 5 }) });
    http.expectOne(meUrl).flush({ user: admin }); // the header catches up
  });

  it('keeps the changes when the quiz changed elsewhere, until the admin discards them', () => {
    create('7');
    load();
    type('#quiz-title', 'Moje');
    fail(save(), 409, { code: 'quiz_changed' });
    expect(shown('save-error')?.textContent).toContain('zmieniono w innym miejscu');
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Moje');
    action('discard');
    load(stored({ title: 'Cudze', version: 9 }));
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Cudze');
    expect(save().request.body.version).toBe(9);
  });

  it('keeps the changes after a lost connection and when another account signs in', () => {
    create('7');
    load();
    type('#quiz-title', 'Moje');
    action('save');
    http.expectOne(`${base}/quizzes/7`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(shown('save-error')?.textContent).toContain('Nie można połączyć się z serwerem');
    auth.user.set({ id: 4, email: 'ewa@example.com', role: 'user' });
    fixture.detectChanges();
    fail(save(), 409, { code: 'account_changed' });
    expect(shown('save-error')?.textContent).toContain('zalogowano inne konto');
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Moje');
  });

  // ------------------------------------------------------------ publishing

  const button = (name: string) => find<HTMLButtonElement>(`[data-action="${name}"]`);
  const publishUrl = `${base}/quizzes/7/publish`;
  const unpublishUrl = `${base}/quizzes/7/unpublish`;
  /** Presses "Wycofaj z publikacji" and answers which quizzes exist. */
  const askUnpublish = (published: number[]) => {
    action('unpublish');
    http
      .expectOne(`${base}/quizzes`)
      .flush({ quizzes: published.map((id) => ({ id, published: true })) });
    fixture.detectChanges();
  };

  it('has nothing to publish before a new quiz is stored', () => {
    create();
    load(null);
    expect(el.querySelector('app-publish-panel')).toBeNull();
  });

  it('names everything that is missing and does not offer to publish', () => {
    create('7');
    load(
      stored({
        problems: [
          { code: 'too_few_questions' },
          { code: 'too_few_parties' },
          { code: 'question_without_stance', questionId: 13 },
          { code: 'party_without_stance', partyId: 3 },
        ],
      }),
    );
    const items = Array.from(el.querySelectorAll('[data-testid="publish-problems"] li'));
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      'Za mało pytań: 3, potrzeba co najmniej 8.',
      'Za mało partii: 2, potrzeba co najmniej 2.',
      'Pytanie 3 („Pytanie 13?”) nie ma stanowiska żadnej partii z quizu.',
      'Partia Gamma nie ma stanowiska w żadnym pytaniu.',
    ]);
    expect(find('[data-testid="stances-hint"] a').getAttribute('href')).toBe(
      '/admin/quizy/7/stanowiska',
    );
    expect(button('publish').disabled).toBe(true);
  });

  it('explains about stances only when stances are missing', () => {
    create('7');
    load(stored({ problems: [{ code: 'too_few_questions' }] }));
    expect(shown('stances-hint')).toBeNull();
    expect(shown('stances-link')?.getAttribute('href')).toBe('/admin/quizy/7/stanowiska');
  });

  it('publishes the version that was loaded, as the user of the page', () => {
    create('7');
    load();
    action('publish');
    const { request } = http.expectOne({ method: 'POST', url: publishUrl });
    expect(request.body).toEqual({ version: 4 });
    expect(request.headers.get('X-Quiz-User')).toBe('3');
  });

  it('takes over the published state and its version', () => {
    create('7');
    load();
    action('remove', questions()[0]); // a question waiting for confirmation
    action('publish');
    expect(button('save').disabled).toBe(true);
    http.expectOne(publishUrl).flush({ quiz: stored({ published: true, version: 5 }) });
    fixture.detectChanges();
    expect(shown('publish-status')?.textContent).toContain('Opublikowano');
    expect(shown('published-note')).not.toBeNull();
    expect(shown('remove-question')).toBeNull();
    expect(button('add-question').disabled).toBe(true);
    expect(find<HTMLInputElement>('.parties input').disabled).toBe(true);
    expect(save().request.body.version).toBe(5);
  });

  it('does not publish while there are unsaved changes', () => {
    create('7');
    load();
    expect(button('publish').disabled).toBe(false);
    type('#quiz-title', 'Zmiana');
    expect(button('publish').disabled).toBe(true);
    expect(shown('save-first')).not.toBeNull();
  });

  it('unpublishes only after a warning, and keeps unsaved changes', () => {
    create('7');
    load(stored({ published: true }));
    type('#quiz-title', 'Zmiana');
    askUnpublish([7, 8]);
    const warning = shown('unpublish-warning')?.textContent;
    expect(warning).toContain('nie zobaczą wyniku');
    expect(warning).not.toContain('jedyny');
    expect(document.activeElement).toBe(button('confirm-unpublish'));
    action('cancel-unpublish');
    expect(shown('unpublish-warning')).toBeNull();

    askUnpublish([7, 8]);
    action('confirm-unpublish');
    const request = http.expectOne({ method: 'POST', url: unpublishUrl });
    expect(request.request.body).toEqual({ version: 4 });
    request.flush({ quiz: stored({ version: 5 }) });
    fixture.detectChanges();
    expect(shown('publish-status')?.textContent).toContain('Wycofano');
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Zmiana');
    expect(find<HTMLInputElement>('.parties input').disabled).toBe(false);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    expect(save().request.body.version).toBe(5);
  });

  it('warns when the site would be left without a quiz, also when that is not known', () => {
    create('7');
    load(stored({ published: true }));
    askUnpublish([7]);
    expect(shown('unpublish-warning')?.textContent).toContain('To jedyny opublikowany quiz');
    action('cancel-unpublish');
    action('unpublish');
    http.expectOne(`${base}/quizzes`).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(shown('unpublish-warning')?.textContent).toContain('Jeśli to jedyny');
  });

  it('shows why the server refused to publish', () => {
    create('7');
    load();
    action('publish');
    const problems = [{ code: 'party_without_stance', partyId: 1 }];
    http
      .expectOne(publishUrl)
      .flush({ code: 'not_publishable', problems }, { status: 422, statusText: 'Error' });
    fixture.detectChanges();
    expect(shown('publish-error')?.textContent).toContain('nie można opublikować');
    expect(shown('publish-problems')?.textContent).toContain('Partia Alfa');
  });

  it('can save and publish again after a reload that interrupts the publish panel', () => {
    create('7');
    load(stored({ published: true }));
    type('#quiz-title', 'Moje');
    fail(save(), 409, { code: 'quiz_changed' });
    action('unpublish');
    const interrupted = http.expectOne(`${base}/quizzes`);
    action('discard');
    expect(interrupted.cancelled).toBe(true);
    load(stored({ published: true, version: 9 }));
    expect(button('unpublish').disabled).toBe(false);
    expect(save().request.body.version).toBe(9);
  });

  it('opens another quiz while the first one is being published', () => {
    create('7');
    load();
    action('publish');
    const interrupted = http.expectOne(publishUrl);
    fixture.componentRef.setInput('id', '8');
    fixture.detectChanges();
    expect(interrupted.cancelled).toBe(true);
    load(stored({ id: 8, title: 'Drugi' }));
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Drugi');
    save('quizzes/8');
  });

  it('accepts no changes while publishing, because they would be locked into the form', () => {
    create('7');
    load();
    action('publish');
    const fields = find<HTMLFieldSetElement>('fieldset.plain');
    expect(fields.disabled).toBe(true);
    action('add-question');
    expect(questions()).toHaveLength(3);
    http.expectOne(publishUrl).flush({ code: 'unavailable' }, { status: 503, statusText: 'Error' });
    fixture.detectChanges();
    expect(fields.disabled).toBe(false);
  });

  it('points to the quiz list when it is not known whether the draft was created', () => {
    create();
    load(null);
    type('#quiz-title', 'Nowy');
    fail(save('quizzes'), 502, {});
    const notice = shown('save-error');
    expect(notice?.textContent).toContain('sprawdź na liście quizów');
    expect(notice?.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe('/admin/quizy');
    expect(find<HTMLInputElement>('#quiz-title').value).toBe('Nowy');
  });

  // --------------------------------------------------------------- leaving

  it('asks before leaving or closing the tab only when something is not saved', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    create('7');
    load();
    const leave = () =>
      TestBed.runInInjectionContext(() =>
        unsavedChangesGuard(fixture.componentInstance, null!, null!, null!),
      );
    const closeTab = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([leave(), closeTab()]).toEqual([true, false]);
    expect(confirm).not.toHaveBeenCalled();
    type('#quiz-title', 'Zmiana');
    expect([leave(), closeTab()]).toEqual([false, true]);
    confirm.mockReturnValue(true);
    expect(leave()).toBe(true);
    confirm.mockRestore();
  });
});
