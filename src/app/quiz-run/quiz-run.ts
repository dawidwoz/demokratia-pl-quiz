import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { readProblem } from '../auth/auth-messages';
import { AuthState } from '../auth/auth-state';
import { QuizApi } from '../quiz-api';
import {
  ANSWER_LABELS,
  Answer,
  MAX_SAVED_PER_QUIZ,
  Quiz,
  QuizResult,
  SubmittedAnswer,
} from '../quiz.models';
import { ResultsApi } from '../results-api';
import {
  ACCOUNT_CHANGED,
  IMAGE_FAILED,
  IMAGE_READY,
  SESSION_EXPIRED,
  saveMessage,
} from '../results-messages';
import { Banners } from '../ui/banners/banners';
import { PartyResults } from '../ui/party-results/party-results';
import { ImageOutcome, ResultImage } from '../ui/result-image/result-image';
import { RouteLine } from '../ui/route-line/route-line';

/**
 * Runs one quiz: one question per screen, then the result as another state of this component.
 * Answers live only in the `answers` signal. They are never written to the URL, router state or
 * browser storage (PRD: anonymous answers leave no trace).
 *
 * A logged-in user may save the result shown, after ticking the consent box: the answers are sent
 * once more, in the POST body, so the server can recompute the result, and the server stores only
 * the party percents (never the answers).
 */
@Component({
  selector: 'app-quiz-run',
  imports: [Banners, DatePipe, PartyResults, ResultImage, RouteLine, RouterLink],
  templateUrl: './quiz-run.html',
  styleUrl: './quiz-run.scss',
})
export class QuizRun {
  private readonly api = inject(QuizApi);
  private readonly resultsApi = inject(ResultsApi);
  protected readonly auth = inject(AuthState);
  private readonly injector = inject(Injector);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private loading: Subscription | null = null;
  private submitting$: Subscription | null = null;
  private saving$: Subscription | null = null;
  private counting$: Subscription | null = null;

  /** Route parameter `id` (bound via withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly options: Answer[] = ['za', 'przeciw', 'wstrzymuje'];
  protected readonly labels = ANSWER_LABELS;

  protected readonly quiz = signal<Quiz | null>(null);
  protected readonly loadFailed = signal(false);
  /** No such quiz: a wrong address, so trying again would not help. */
  protected readonly notFound = signal(false);
  protected readonly index = signal(0);
  protected readonly answers = signal<Record<number, Answer>>({});
  protected readonly result = signal<QuizResult | null>(null);
  /** When the result arrived: the date on its image. */
  protected readonly resultDate = signal(new Date());
  /** How the image export of this result ended. */
  protected readonly imageOutcome = linkedSignal<unknown, ImageOutcome>({
    source: this.result,
    computation: () => null,
  });
  protected readonly imageReady = IMAGE_READY;
  protected readonly imageFailed = IMAGE_FAILED;
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);

  /** Saving the result (logged-in users only). The consent box starts unticked every time. */
  protected readonly consent = signal(false);
  protected readonly saving = signal(false);
  protected readonly savedId = signal<number | null>(null);
  protected readonly saveError = signal<string | null>(null);
  /** How many results of this quiz the user has saved already; null until known (or unknown). */
  private readonly savedOfQuiz = signal<number | null>(null);
  /** The user the save panel was last shown to. */
  private panelUserId: number | null = null;
  protected readonly capReached = computed(() => (this.savedOfQuiz() ?? 0) >= MAX_SAVED_PER_QUIZ);
  protected readonly maxSaved = MAX_SAVED_PER_QUIZ;

  protected readonly question = computed(() => this.quiz()?.questions[this.index()] ?? null);
  protected readonly total = computed(() => this.quiz()?.questions.length ?? 0);
  /** Place in the quiz in percent. It counts screens, not answers, like the text above the line. */
  protected readonly position = computed(() => ((this.index() + 1) / this.total()) * 100);
  protected readonly isLast = computed(() => this.index() >= this.total() - 1);
  protected readonly answeredCount = computed(() => Object.keys(this.answers()).length);
  protected readonly canSubmit = computed(() => {
    const quiz = this.quiz();
    return quiz !== null && this.answeredCount() >= quiz.minAnswered;
  });
  protected readonly selected = computed(() => {
    const question = this.question();
    return question ? (this.answers()[question.id] ?? null) : null;
  });

  /**
   * The result's "why" section: for each question, the user's own answer next to every party's
   * stance. Parties follow the quiz's party order for every question, never the score ranking.
   * Built only from state this component already holds (nothing is stored anywhere).
   */
  protected readonly details = computed(() => {
    const quiz = this.quiz();
    const result = this.result();
    if (!quiz || !result) return [];
    const answers = this.answers();
    const positionsByQuestion = new Map(result.questions.map((item) => [item.id, item.positions]));
    return quiz.questions.map((question, index) => {
      const byParty = new Map(
        (positionsByQuestion.get(question.id) ?? []).map((position) => [
          position.partyId,
          position,
        ]),
      );
      const answer = answers[question.id];
      return {
        id: question.id,
        number: index + 1,
        text: question.text,
        answer: answer ? ANSWER_LABELS[answer] : null,
        parties: quiz.parties.map((party) => ({
          id: party.id,
          name: party.name,
          position: byParty.get(party.id) ?? null,
        })),
      };
    });
  });

  constructor() {
    // Angular reuses this component when only the route id changes (browser Back/Forward between two
    // quizzes), so (re)load whenever `id` changes and drop everything that belonged to the old quiz.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    // Once a result is shown to a logged-in user, find out whether saving it would push out their
    // oldest saved result of this quiz. Anonymous visitors never trigger a request.
    effect(() => {
      const quiz = this.quiz();
      const shown = this.result() !== null;
      const user = this.auth.user();
      if (!quiz || !shown || !user) return;
      untracked(() => {
        // Another account now: consent and the saved state belonged to the previous one.
        if (this.panelUserId !== null && this.panelUserId !== user.id) {
          this.resetSave();
          this.saveError.set(ACCOUNT_CHANGED);
        }
        this.panelUserId = user.id;
        this.countSaved(quiz.id);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.loading?.unsubscribe();
      this.submitting$?.unsubscribe();
      this.saving$?.unsubscribe();
      this.counting$?.unsubscribe();
    });
  }

  protected load(): void {
    this.loading?.unsubscribe();
    this.submitting$?.unsubscribe();
    this.quiz.set(null);
    this.loadFailed.set(false);
    this.notFound.set(false);
    this.index.set(0);
    this.answers.set({});
    this.result.set(null);
    this.submitting.set(false);
    this.submitError.set(null);
    this.resetSave();

    const id = Number(this.id());
    if (!Number.isInteger(id) || id < 1) {
      this.notFound.set(true);
      return;
    }
    this.loading = this.api.getQuiz(id).subscribe({
      next: (quiz) => this.quiz.set(quiz),
      error: (error: unknown) =>
        (readProblem(error).status === 404 ? this.notFound : this.loadFailed).set(true),
    });
  }

  // While the result is being computed the answers must not change: the result shown, its details and a
  // later save must all come from the same answers.
  protected choose(answer: Answer): void {
    const question = this.question();
    if (!question || this.submitting()) return;
    this.answers.update((current) => ({ ...current, [question.id]: answer }));
    this.submitError.set(null);
    this.advance();
  }

  protected skip(): void {
    const question = this.question();
    if (!question || this.submitting()) return;
    this.answers.update((current) => {
      const { [question.id]: _removed, ...rest } = current;
      return rest;
    });
    this.advance();
  }

  protected back(): void {
    if (this.submitting()) return;
    this.index.update((value) => Math.max(0, value - 1));
  }

  protected submit(): void {
    const quiz = this.quiz();
    if (!quiz || !this.canSubmit() || this.submitting()) return;
    const payload = this.payload(quiz);

    this.submitting.set(true);
    this.submitError.set(null);
    this.submitting$ = this.api.submitAnswers(quiz.id, payload).subscribe({
      next: (result) => {
        this.result.set(result);
        this.resultDate.set(new Date());
        this.submitting.set(false);
        this.focus('#result-heading');
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.submitError.set(this.describeSubmitError(error, quiz.minAnswered));
      },
    });
  }

  protected restart(): void {
    this.answers.set({});
    this.index.set(0);
    this.result.set(null);
    this.submitError.set(null);
    this.resetSave();
    this.focus('#question-heading');
  }

  protected setConsent(event: Event): void {
    this.consent.set((event.target as HTMLInputElement).checked);
    this.saveError.set(null);
  }

  /** Saves the result shown, with the consent the user just gave. */
  protected save(): void {
    const quiz = this.quiz();
    const user = this.auth.user();
    if (!quiz || !user || !this.result() || !this.consent()) return;
    if (this.saving() || this.savedId() !== null) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.saving$ = this.resultsApi.save(quiz.id, this.payload(quiz), user.id).subscribe({
      next: (response) => {
        this.saving.set(false);
        this.savedId.set(response.result.id);
        this.focus('[data-testid="saved"]'); // the save panel is gone
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const problem = readProblem(error);
        this.saveError.set(saveMessage(problem));
        // The session ended or belongs to someone else now: let the header and this page show it.
        if (problem.status === 401 || problem.code === 'account_changed') this.auth.refresh();
      },
    });
  }

  /** The answered questions in quiz order; skipped ones are left out. */
  private payload(quiz: Quiz): SubmittedAnswer[] {
    const current = this.answers();
    return quiz.questions
      .filter((question) => current[question.id] !== undefined)
      .map((question) => ({ questionId: question.id, answer: current[question.id] }));
  }

  private countSaved(quizId: number): void {
    this.counting$?.unsubscribe();
    this.savedOfQuiz.set(null);
    this.counting$ = this.resultsApi.list().subscribe({
      next: (response) =>
        this.savedOfQuiz.set(response.results.filter((item) => item.quizId === quizId).length),
      error: (error: unknown) => {
        // The session ended while the quiz was being answered: say so now, not after the consent.
        if (readProblem(error).status === 401) {
          this.saveError.set(SESSION_EXPIRED);
          this.auth.refresh();
        }
        // Otherwise the count stays unknown: no warning, saving still works.
      },
    });
  }

  private resetSave(): void {
    this.saving$?.unsubscribe();
    this.counting$?.unsubscribe();
    this.consent.set(false);
    this.saving.set(false);
    this.savedId.set(null);
    this.saveError.set(null);
    this.savedOfQuiz.set(null);
    this.panelUserId = null;
  }

  private advance(): void {
    if (!this.isLast()) this.index.update((value) => value + 1);
  }

  /** The button just used is gone, so the focus moves to what replaced it. */
  private focus(selector: string): void {
    afterNextRender(
      { read: () => this.page.querySelector<HTMLElement>(selector)?.focus() },
      { injector: this.injector },
    );
  }

  private describeSubmitError(error: unknown, minAnswered: number): string {
    if (error instanceof HttpErrorResponse && error.status === 422) {
      return `Aby zobaczyć wynik, odpowiedz na co najmniej ${minAnswered} pytań.`;
    }
    return 'Nie udało się obliczyć wyniku. Spróbuj ponownie za chwilę.';
  }
}
