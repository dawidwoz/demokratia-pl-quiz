import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { AuthState } from '../auth/auth-state';
import { TERMS_VERSION } from '../legal/legal.config';
import { Quiz, QuizResult, SavedResult } from '../quiz.models';
import { ResultImageSaver } from '../ui/result-image/result-image-saver';
import { QuizRun } from './quiz-run';

const quiz: Quiz = {
  id: 1,
  title: 'Quiz',
  isSample: true,
  minAnswered: 4,
  questions: Array.from({ length: 8 }, (_, i) => ({
    id: i + 1,
    text: `Pytanie ${i + 1}`,
    source: { label: `Źródło ${i + 1}`, url: null, date: '2025-02-11' },
  })),
  parties: [
    { id: 1, name: 'Partia A' },
    { id: 2, name: 'Partia B' },
  ],
};

const result: QuizResult = {
  answered: 4,
  total: 8,
  parties: [
    { id: 1, name: 'Partia A', percent: 63, counted: 4 },
    { id: 2, name: 'Partia B', percent: null, counted: 0 },
  ],
  // Partia A has a stance on every question (the first with a linked source); Partia B only on the
  // first one, and without a justification.
  questions: quiz.questions.map((question) => ({
    id: question.id,
    positions: [
      {
        partyId: 1,
        stance: 'za' as const,
        justification: `Uzasadnienie A${question.id}`,
        source: {
          label: `Źródło stanowiska ${question.id}`,
          url: question.id === 1 ? 'https://example.org/glosowanie' : null,
          date: '2025-03-05',
        },
      },
      ...(question.id === 1
        ? [
            {
              partyId: 2,
              stance: 'przeciw' as const,
              justification: null,
              source: { label: 'Źródło B1', url: null, date: '2025-04-01' },
            },
          ]
        : []),
    ],
  })),
};

describe('QuizRun', () => {
  let fixture: ComponentFixture<QuizRun>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const click = (selector: string) => {
    const button = el.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error(`no element for ${selector}`);
    button.click();
    fixture.detectChanges();
  };
  const answer = (value: string) => click(`[data-answer="${value}"]`);
  const skip = () => click('[data-action="skip"]');
  const submitButton = () => el.querySelector<HTMLButtonElement>('[data-action="submit"]');

  // Node 25's built-in localStorage shadows jsdom's and has no methods, so watch the Storage API
  // itself: any browser-storage write by the component would go through Storage.prototype.setItem.
  let storageWrites: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    storageWrites = vi.spyOn(Storage.prototype, 'setItem');
    TestBed.configureTestingModule({
      imports: [QuizRun],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(QuizRun);
    fixture.componentRef.setInput('id', '1');
    el = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne(`${environment.apiBaseUrl}/quizzes/1`).flush(quiz);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    storageWrites.mockRestore();
  });

  // Answers questions 1-3, skips 4-8: three answered, which is below half of eight.
  const answerThreeSkipRest = () => {
    answer('za');
    answer('przeciw');
    answer('wstrzymuje');
    for (let i = 0; i < 5; i++) skip();
  };

  it('shows the question source and date on every question screen', () => {
    for (let n = 1; n <= 8; n++) {
      expect(el.textContent).toContain(`Źródło ${n}`);
      expect(el.textContent).toContain('11.02.2025');
      skip();
    }
  });

  it('disables "Pokaż wynik" at 3 of 8 answered and enables it at 4 of 8', () => {
    answerThreeSkipRest();
    expect(submitButton()?.disabled).toBe(true);
    expect(el.querySelector('[data-testid="gate-hint"]')?.textContent).toContain('4 z 8');

    click('[data-action="back"]'); // question 7
    answer('za'); // question 7 answered, moves to the last question
    expect(submitButton()?.disabled).toBe(false);
    expect(el.querySelector('[data-testid="gate-hint"]')).toBeNull();
  });

  it('does not count skipped questions as answered', () => {
    answer('za');
    skip();
    skip();
    skip();
    skip();
    skip();
    skip();
    skip(); // last question, answered count stays at 1
    expect(submitButton()?.disabled).toBe(true);
  });

  it('puts the point at the place in the quiz, whatever was answered or skipped', () => {
    const at = () => {
      const line = el.querySelector<HTMLElement>('app-route-line');
      return Number(line?.style.getPropertyValue('--at'));
    };
    expect(at()).toBe(1 / 8);
    answer('za');
    for (let i = 0; i < 5; i++) skip();
    expect(el.textContent).toContain('Pytanie 7 z 8');
    expect(at()).toBe(0.875);
    click('[data-action="back"]');
    expect(at()).toBe(0.75);
  });

  it('posts only the answered questions and renders the result', () => {
    answerThreeSkipRest();
    click('[data-action="back"]');
    answer('za');
    click('[data-action="submit"]');

    const req = http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`);
    expect(req.request.body).toEqual({
      answers: [
        { questionId: 1, answer: 'za' },
        { questionId: 2, answer: 'przeciw' },
        { questionId: 3, answer: 'wstrzymuje' },
        { questionId: 7, answer: 'za' },
      ],
    });
    req.flush(result);
    fixture.detectChanges();

    expect(el.textContent).toContain('63%');
    // The denominator is the number of questions the user answered (4), not the quiz total (8).
    expect(el.textContent).toContain('na podstawie 4 z 4 pytań');
    expect(el.textContent).toContain('brak danych');
    expect(el.querySelector('.lead')?.textContent).toContain('Twoje odpowiedzi: 4 z 8 pytań');
  });

  describe('result details ("Dlaczego taki wynik")', () => {
    // Answers 1-3 and 7, skips the rest, submits and shows the given result.
    const showResult = (shown: QuizResult = result) => {
      answerThreeSkipRest();
      click('[data-action="back"]');
      answer('za');
      click('[data-action="submit"]');
      http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`).flush(shown);
      fixture.detectChanges();
    };
    const blocks = () => Array.from(el.querySelectorAll('[data-testid="question-details"]'));
    const block = (number: number) => blocks()[number - 1] as HTMLDetailsElement;

    it('renders one collapsed block per question, skipped ones included', () => {
      showResult();
      expect(blocks().length).toBe(8);
      expect(blocks().every((item) => !(item as HTMLDetailsElement).open)).toBe(true);
      expect(block(1).textContent).toContain('1. Pytanie 1');
      expect(block(8).textContent).toContain('8. Pytanie 8');
    });

    it('shows the user’s own answer, or that the question was skipped', () => {
      showResult();
      expect(block(1).querySelector('summary')?.textContent).toContain('Twoja odpowiedź: Za');
      expect(block(2).querySelector('summary')?.textContent).toContain('Twoja odpowiedź: Przeciw');
      expect(block(3).querySelector('summary')?.textContent).toContain(
        'Twoja odpowiedź: Wstrzymuję się',
      );
      expect(block(4).querySelector('summary')?.textContent).toContain('Pominięte');
      expect(block(4).querySelector('summary')?.textContent).not.toContain('Twoja odpowiedź');
      const looksSkipped = [1, 2, 3, 4].map((n) =>
        block(n).querySelector('.your-answer')?.classList.contains('skipped'),
      );
      expect(looksSkipped).toEqual([false, false, false, true]);
    });

    it('shows each party’s stance with justification, source link and date', () => {
      showResult();
      const text = block(1).textContent ?? '';
      expect(text).toContain('Partia A:');
      expect(text).toContain('Uzasadnienie A1');
      expect(text).toContain('Źródło stanowiska 1');
      expect(text).toContain('05.03.2025');
      const link = block(1).querySelector<HTMLAnchorElement>(
        'a[href="https://example.org/glosowanie"]',
      );
      expect(link?.textContent).toContain('Źródło stanowiska 1');
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link?.getAttribute('target')).toBe('_blank');
      // Without a URL the label is shown as plain text, not as a link.
      expect(block(2).querySelector('a')).toBeNull();
      expect(block(2).textContent).toContain('Źródło stanowiska 2');
    });

    it('names the stance as text', () => {
      showResult();
      const rows = block(1).querySelectorAll('.stance');
      expect(Array.from(rows).map((row) => row.textContent?.trim())).toEqual(['Za', 'Przeciw']);
    });

    it('shows "Brak stanowiska" for a party without a stance and a note for a missing justification', () => {
      showResult();
      expect(block(2).textContent).toMatch(/Partia B:\s*Brak stanowiska/);
      expect(block(1).textContent).toContain('Brak uzasadnienia w danych');
      expect(block(2).textContent).not.toContain('Brak uzasadnienia w danych');
    });

    it('lists parties in the quiz order, whatever the ranking of the result is', () => {
      // The API ranks Partia B first here; the details must still start with Partia A.
      const ranked: QuizResult = {
        ...result,
        parties: [
          { id: 2, name: 'Partia B', percent: 80, counted: 1 },
          { id: 1, name: 'Partia A', percent: 10, counted: 4 },
        ],
        questions: result.questions.map((item) => ({
          ...item,
          positions: item.id === 1 ? [...item.positions].reverse() : item.positions,
        })),
      };
      showResult(ranked);
      const names = Array.from(block(1).querySelectorAll('.positions li strong')).map((n) =>
        n.textContent?.trim(),
      );
      expect(names).toEqual(['Partia A:', 'Partia B:']);
    });

    it('renders justification text as text, never as HTML', () => {
      const hostile: QuizResult = {
        ...result,
        questions: result.questions.map((item) => ({
          ...item,
          positions: item.positions.map((position) => ({
            ...position,
            justification: '<b>pogrubione</b><img src="x" onerror="alert(1)">',
          })),
        })),
      };
      showResult(hostile);
      expect(block(1).textContent).toContain('<b>pogrubione</b>');
      expect(block(1).querySelector('b')).toBeNull();
      expect(block(1).querySelector('img')).toBeNull();
    });

    it('"Rozwiąż jeszcze raz" clears the details together with the answers', () => {
      showResult();
      click('.actions button.button');
      expect(blocks().length).toBe(0);
      expect(el.textContent).toContain('Pytanie 1 z 8');
    });
  });

  it('ignores answer, skip and back while the result is being computed', () => {
    answerThreeSkipRest();
    click('[data-action="back"]');
    answer('za');
    answer('za'); // the last question
    click('[data-action="submit"]');
    const request = http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`);
    const buttons = ['[data-answer="przeciw"]', '[data-action="skip"]', '[data-action="back"]'];
    for (const selector of buttons) {
      const button = el.querySelector<HTMLButtonElement>(selector);
      expect(button?.disabled).toBe(true);
      // The guard must hold even for a click that got in before the button was disabled.
      button!.disabled = false;
      button!.click();
      fixture.detectChanges();
    }
    request.flush(result);
    fixture.detectChanges();
    const last = Array.from(el.querySelectorAll('[data-testid="question-details"]')).at(-1);
    expect(last?.textContent).toContain('Twoja odpowiedź: Za');
  });

  it('shows an explanation when the API answers 422', () => {
    answerThreeSkipRest();
    click('[data-action="back"]');
    answer('za');
    click('[data-action="submit"]');
    http
      .expectOne(`${environment.apiBaseUrl}/quizzes/1/result`)
      .flush({ code: 'insufficient_answers' }, { status: 422, statusText: 'Unprocessable' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('co najmniej 4');
  });

  it('never writes answers to localStorage or sessionStorage', () => {
    answerThreeSkipRest();
    click('[data-action="back"]');
    answer('za');
    click('[data-action="submit"]');
    http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`).flush(result);
    fixture.detectChanges();
    expect(storageWrites).not.toHaveBeenCalled();
  });

  it('reloads the quiz and drops old answers when only the route id changes', () => {
    answer('za');
    expect(el.querySelector('[aria-pressed="true"]')).toBeNull(); // moved on to question 2
    click('[data-action="back"]');
    expect(el.querySelector('[aria-pressed="true"]')).not.toBeNull(); // question 1 is answered

    fixture.componentRef.setInput('id', '2');
    fixture.detectChanges();
    http.expectOne(`${environment.apiBaseUrl}/quizzes/2`).flush({
      ...quiz,
      id: 2,
      questions: [
        { id: 21, text: 'Inne pytanie', source: { label: 'Inne źródło', url: null, date: null } },
      ],
      minAnswered: 1,
    });
    fixture.detectChanges();

    expect(el.textContent).toContain('Inne pytanie');
    expect(el.textContent).toContain('Pytanie 1 z 1');
    expect(el.querySelector('[aria-pressed="true"]')).toBeNull();
  });

  describe('when the quiz cannot be shown', () => {
    const open = (id: string) => {
      fixture.componentRef.setInput('id', id);
      fixture.detectChanges();
    };
    const retry = () => el.querySelector('[data-action="retry"]');

    it('says there is no such quiz on 404, with a way back and no retry', () => {
      open('999');
      http
        .expectOne(`${environment.apiBaseUrl}/quizzes/999`)
        .flush({ status: 'not_found' }, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      const notice = el.querySelector('[data-testid="not-found"]');
      expect(notice?.textContent).toContain('Nie ma takiego quizu.');
      expect(notice?.querySelector('a[href="/"]')).not.toBeNull();
      expect(retry()).toBeNull();
    });

    it('says the same for an address that is not a quiz id, without asking the API', () => {
      for (const id of ['abc', '0', '1.5']) {
        open(id);
        expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
        expect(retry()).toBeNull();
      }
    });

    it('offers a retry when the server fails, and recovers', () => {
      open('2');
      const url = `${environment.apiBaseUrl}/quizzes/2`;
      http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="load-error"]')?.textContent).toContain(
        'Nie udało się wczytać quizu.',
      );
      expect(el.querySelector('[data-testid="not-found"]')).toBeNull();
      click('[data-action="retry"]');
      expect(el.querySelector('[role="status"]')?.textContent).toContain('Ładowanie…');
      http.expectOne(url).flush({ ...quiz, id: 2 });
      fixture.detectChanges();
      expect(el.textContent).toContain('Pytanie 1 z 8');
      expect(el.querySelector('[data-testid="load-error"]')).toBeNull();
    });
  });

  it('announces the number and the text of the next question and keeps the focus on the button', () => {
    document.body.append(el);
    const button = el.querySelector<HTMLButtonElement>('[data-answer="za"]')!;
    button.focus();
    answer('za');
    const live = el.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toContain('Pytanie 2 z 8');
    expect(live?.querySelector('h1')?.textContent).toBe('Pytanie 2');
    expect(document.activeElement).toBe(button);
  });

  it('moves the focus to the heading of the result, and of the first question after a restart', () => {
    document.body.append(el); // only an element in the document can take the focus
    answerThreeSkipRest();
    click('[data-action="back"]');
    answer('za');
    click('[data-action="submit"]');
    expect(submitButton()?.textContent).toContain('Liczenie wyniku…');
    http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`).flush(result);
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('result-heading');
    click('.actions button.button');
    expect(document.activeElement?.id).toBe('question-heading');
  });

  it('ignores a late response from a previous id', () => {
    fixture.componentRef.setInput('id', '2');
    fixture.detectChanges();
    const second = http.expectOne(`${environment.apiBaseUrl}/quizzes/2`);
    fixture.componentRef.setInput('id', '3');
    fixture.detectChanges();
    const third = http.expectOne(`${environment.apiBaseUrl}/quizzes/3`);
    expect(second.cancelled).toBe(true);
    third.flush({ ...quiz, id: 3 });
    fixture.detectChanges();
    expect(el.textContent).toContain('Pytanie 1 z 8');
  });

  describe('exporting the result as an image', () => {
    const png = new Blob(['png']);
    const exportButton = () => el.querySelector<HTMLButtonElement>('[data-action="export-image"]');
    const showResult = () => {
      for (let i = 0; i < 8; i++) answer('za');
      click('[data-action="submit"]');
      http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`).flush(result);
      fixture.detectChanges();
    };

    it('is offered only with a result, before and after the API says nobody is signed in', () => {
      expect(exportButton()).toBeNull();
      showResult();
      expect(exportButton()).not.toBeNull();
      TestBed.inject(AuthState).ready.set(true);
      fixture.detectChanges();
      expect(exportButton()).not.toBeNull();
    });

    it('is offered to a signed-in user too', () => {
      const auth = TestBed.inject(AuthState);
      auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
      auth.ready.set(true);
      showResult();
      http.expectOne(`${environment.apiBaseUrl}/results`).flush({ results: [] });
      fixture.detectChanges();
      expect(exportButton()).not.toBeNull();
    });

    it('makes the image from the result shown, without a request or a storage write', async () => {
      const saver = TestBed.inject(ResultImageSaver);
      const create = vi.spyOn(saver, 'create').mockResolvedValue(png);
      const download = vi.spyOn(saver, 'download').mockReturnValue();
      showResult();
      click('[data-action="export-image"]');
      await fixture.whenStable();
      const content = create.mock.calls[0][0];
      expect(content.title).toBe('Quiz');
      expect(content.sampleNote).not.toBeNull();
      expect(content.date).toMatch(/^Wynik z \d{2}\.\d{2}\.\d{4}$/);
      expect(content.parties.map((party) => [party.name, party.value])).toEqual([
        ['Partia A', '63%'],
        ['Partia B', 'brak danych'],
      ]);
      expect(download).toHaveBeenCalledWith(png);
      fixture.detectChanges();
      expect(el.querySelector('app-banners [data-testid="image-ready"]')).not.toBeNull();
      expect(storageWrites).not.toHaveBeenCalled();
      // afterEach checks that no request was sent.
    });
  });

  describe('saving the result', () => {
    const resultsUrl = `${environment.apiBaseUrl}/results`;
    const saved = (id: number, quizId = 1): SavedResult => ({
      id,
      quizId,
      quizTitle: 'Quiz',
      savedAt: '2026-11-29T10:00:00.000Z',
      answered: 4,
      total: 8,
      parties: result.parties,
    });
    const savedList = (ofThisQuiz: number, ofOtherQuiz = 0) => ({
      results: [
        ...Array.from({ length: ofThisQuiz }, (_, i) => saved(i + 1)),
        ...Array.from({ length: ofOtherQuiz }, (_, i) => saved(100 + i, 2)),
      ],
    });

    let auth: AuthState;
    const signIn = () => {
      auth = TestBed.inject(AuthState);
      auth.user.set({ id: 3, email: 'jan@example.com', role: 'user' });
      auth.ready.set(true);
    };
    // Answers 1-3 and 7, skips the rest, submits and shows the result.
    const showResult = () => {
      answerThreeSkipRest();
      click('[data-action="back"]');
      answer('za');
      click('[data-action="submit"]');
      http.expectOne(`${environment.apiBaseUrl}/quizzes/1/result`).flush(result);
      fixture.detectChanges();
    };
    const panel = () => el.querySelector('[data-testid="save-panel"]');
    const saveButton = () => el.querySelector<HTMLButtonElement>('[data-action="save"]');
    const tickConsent = () => click('[data-testid="save-consent"]');

    it('shows nothing about saving until the API has said who is signed in', () => {
      showResult();
      expect(panel()).toBeNull();
      expect(el.querySelector('[data-testid="save-hint"]')).toBeNull();
    });

    it('tells an anonymous visitor to log in before the quiz and asks the API nothing', () => {
      TestBed.inject(AuthState).ready.set(true);
      showResult();
      expect(panel()).toBeNull();
      expect(saveButton()).toBeNull();
      const hint = el.querySelector('[data-testid="save-hint"]');
      expect(hint?.textContent).toContain('zaloguj się przed rozwiązaniem quizu');
      expect(hint?.querySelector('a[href="/logowanie"]')).not.toBeNull();
      expect(hint?.querySelector('a[href="/rejestracja"]')).not.toBeNull();
      http.expectNone(resultsUrl);
    });

    it('saves only after consent, sending the answers once and linking to the saved result', () => {
      signIn();
      showResult();
      http.expectOne({ method: 'GET', url: resultsUrl }).flush(savedList(9, 3));
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
      expect(el.querySelector('[data-testid="cap-warning"]')).toBeNull();
      const consent = el.querySelector<HTMLInputElement>('[data-testid="save-consent"]');
      expect(consent?.checked).toBe(false);
      expect(saveButton()?.disabled).toBe(true);

      tickConsent();
      expect(saveButton()?.disabled).toBe(false);
      click('[data-action="save"]');
      const req = http.expectOne({ method: 'POST', url: resultsUrl });
      expect(req.request.body).toEqual({
        quizId: 1,
        answers: [
          { questionId: 1, answer: 'za' },
          { questionId: 2, answer: 'przeciw' },
          { questionId: 3, answer: 'wstrzymuje' },
          { questionId: 7, answer: 'za' },
        ],
        consent: true,
        consentVersion: TERMS_VERSION,
      });
      expect(req.request.headers.get('X-Quiz-User')).toBe('3');
      req.flush({ result: saved(42) });
      fixture.detectChanges();

      const done = el.querySelector('[data-testid="saved"]');
      expect(done?.textContent).toContain('Wynik zapisany');
      expect(done?.querySelector('a')?.getAttribute('href')).toBe('/moje-wyniki/42');
      expect(saveButton()).toBeNull();
      expect(storageWrites).not.toHaveBeenCalled();
    });

    it('moves the focus to the "saved" banner, because the save panel is gone', () => {
      document.body.append(el);
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http.expectOne({ method: 'POST', url: resultsUrl }).flush({ result: saved(42) });
      fixture.detectChanges();
      expect(panel()).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('app-banners [data-testid="saved"]'));
    });

    it('warns at 10 saved results of this quiz that the oldest will be deleted', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(10));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="cap-warning"]')?.textContent).toContain(
        'Zapisanie nowego usunie najstarszy',
      );
    });

    it('shows no warning and still lets the user save when the list cannot be read', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="cap-warning"]')).toBeNull();
      tickConsent();
      expect(saveButton()?.disabled).toBe(false);
    });

    it('on an expired session says so, asks who is signed in and switches to the login hint', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http
        .expectOne({ method: 'POST', url: resultsUrl })
        .flush(
          { status: 'error', code: 'unauthenticated' },
          { status: 401, statusText: 'Unauthorized' },
        );
      http.expectOne(`${environment.apiBaseUrl}/auth/me`).flush({ user: null });
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="save-error"]')?.textContent).toContain(
        'Sesja wygasła',
      );
      expect(panel()).toBeNull();
      expect(el.querySelector('[data-testid="save-hint"]')).not.toBeNull();
    });

    it('says the session expired before the user consents, when the count already gets 401', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
      http.expectOne(`${environment.apiBaseUrl}/auth/me`).flush({ user: null });
      fixture.detectChanges();
      expect(panel()).toBeNull();
      expect(el.querySelector('[data-testid="save-error"]')?.textContent).toContain(
        'Sesja wygasła',
      );
    });

    it('drops the consent and says so when another account is signed in', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http
        .expectOne({ method: 'POST', url: resultsUrl })
        .flush(
          { status: 'error', code: 'account_changed' },
          { status: 409, statusText: 'Conflict' },
        );
      http
        .expectOne(`${environment.apiBaseUrl}/auth/me`)
        .flush({ user: { id: 4, email: 'ewa@example.com', role: 'user' } });
      fixture.detectChanges();
      http.expectOne({ method: 'GET', url: resultsUrl }).flush(savedList(0));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="save-error"]')?.textContent).toContain(
        'zalogowano inne konto',
      );
      expect(el.querySelector<HTMLInputElement>('[data-testid="save-consent"]')?.checked).toBe(
        false,
      );
      expect(saveButton()?.disabled).toBe(true);
    });

    it('asks to reload when the policy changed since the page was opened', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http
        .expectOne({ method: 'POST', url: resultsUrl })
        .flush(
          { status: 'error', code: 'consent_outdated' },
          { status: 409, statusText: 'Conflict' },
        );
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="save-error"]')?.textContent).toContain(
        'Polityka Prywatności zmieniła się',
      );
    });

    it('shows a generic message when the server fails, and keeps the panel', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http
        .expectOne({ method: 'POST', url: resultsUrl })
        .flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="save-error"]')?.textContent).toContain(
        'Coś poszło nie tak',
      );
      expect(saveButton()?.disabled).toBe(false);
    });

    it('"Rozwiąż jeszcze raz" clears the consent and the saved state', () => {
      signIn();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(0));
      fixture.detectChanges();
      tickConsent();
      click('[data-action="save"]');
      http.expectOne({ method: 'POST', url: resultsUrl }).flush({ result: saved(42) });
      fixture.detectChanges();

      const restart = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Rozwiąż jeszcze raz'),
      );
      restart?.click();
      fixture.detectChanges();
      showResult();
      http.expectOne(resultsUrl).flush(savedList(1));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="saved"]')).toBeNull();
      expect(el.querySelector<HTMLInputElement>('[data-testid="save-consent"]')?.checked).toBe(
        false,
      );
      expect(saveButton()?.disabled).toBe(true);
    });
  });
});

describe('QuizRun with a quiz that has no questions', () => {
  it('shows a message with a way back instead of a blank page', () => {
    TestBed.configureTestingModule({
      imports: [QuizRun],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(QuizRun);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    http
      .expectOne(`${environment.apiBaseUrl}/quizzes/1`)
      .flush({ ...quiz, questions: [], minAnswered: 0 });
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Ten quiz nie ma jeszcze pytań');
    expect(el.querySelector('a[href="/"]')).not.toBeNull();
    http.verify();
  });
});
