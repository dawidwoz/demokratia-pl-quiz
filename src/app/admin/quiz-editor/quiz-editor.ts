import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { AbstractControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';

import { genericMessage, readProblem } from '../../auth/auth-messages';
import { AuthState } from '../../auth/auth-state';
import { Party } from '../../quiz.models';
import { AdminApi } from '../admin-api';
import { AdminDenied } from '../admin-denied';
import {
  INVALID_FIELDS,
  LIMITS,
  MAX_QUESTIONS,
  fieldMessage,
  isUncertain,
  readFieldErrors,
  saveMessage,
} from '../admin-messages';
import { AdminQuestion, AdminQuiz } from '../admin.models';
import { HasUnsavedChanges } from '../unsaved-changes.guard';
import { PublishPanel } from './publish-panel';
import {
  QuestionForm,
  applyFieldErrors,
  questionForm,
  quizForm,
  revalidate,
  toQuizInput,
} from './quiz-form';

type State = 'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'not-found' | 'error';

/**
 * Edits a whole quiz on one page and saves it with one request. Without an `id` it creates a draft.
 *
 * Once the form is open it stays, whatever happens to the session: it keeps the user id it was loaded
 * with and does not follow AuthState, so an expired session or a failed save never costs the admin
 * their changes. They live in memory only, never in browser storage.
 *
 * There is no submit button on purpose: Enter in a text field must not save a published quiz.
 */
@Component({
  selector: 'app-quiz-editor',
  imports: [AdminDenied, NgTemplateOutlet, PublishPanel, ReactiveFormsModule, RouterLink],
  templateUrl: './quiz-editor.html',
  styleUrl: './quiz-editor.scss',
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
})
export class QuizEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthState);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly page: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private request: Subscription | null = null;
  /** The `id` the open form belongs to; meaningful only in the 'ready' state. */
  private openId: string | undefined;
  private removedIds: number[] = [];

  /** Route parameter (bound via withComponentInputBinding); absent for a new quiz. */
  readonly id = input<string>();

  /** Whose session the form was loaded with. */
  protected readonly userId = signal(0);
  protected readonly limits = LIMITS;
  protected readonly maxQuestions = MAX_QUESTIONS;
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  /** The quiz as last stored; null until a new one is saved. */
  protected readonly quiz = signal<AdminQuiz | null>(null);
  protected readonly parties = signal<Party[]>([]);
  protected readonly form = signal(quizForm(null, []));
  protected readonly expanded = signal<ReadonlySet<QuestionForm>>(new Set());
  /** The question whose removal waits for confirmation. */
  protected readonly removing = signal<QuestionForm | null>(null);
  protected readonly saving = signal(false);
  /** The publish panel waits for the server. */
  protected readonly publishing = signal(false);
  protected readonly saveError = signal('');
  /** Which way out to offer next to the save error. */
  protected readonly remedy = signal<'login' | 'reload' | 'list' | null>(null);
  protected readonly savedMessage = signal('');
  /** Read out by screen readers after a question moves or disappears. */
  protected readonly announcement = signal('');

  constructor() {
    if (this.router.currentNavigation()?.extras.info === 'created') {
      this.savedMessage.set('Utworzono wersję roboczą. Nie widać jej na stronie.');
    }
    effect(() => {
      const id = this.id();
      const ready = this.auth.ready();
      const user = this.auth.user();
      untracked(() => {
        if (!ready || (this.state() === 'ready' && this.openId === id)) return;
        if (user?.role === 'admin') this.load();
        else this.deny(user ? 'forbidden' : 'unauthenticated');
      });
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  hasUnsavedChanges(): boolean {
    return this.state() === 'ready' && this.form().dirty;
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected load(): void {
    this.request?.unsubscribe();
    // While a form is open the header may have lost the session; the API decides either way.
    const userId = this.auth.user()?.id ?? this.userId();
    const openId = this.id();
    const id = openId === undefined ? null : Number(openId);
    if (id !== null && !(Number.isInteger(id) && id > 0)) {
      this.state.set('not-found');
      return;
    }
    this.state.set('loading');
    this.saving.set(false);
    this.publishing.set(false); // the panel is removed while loading, so its request cannot report back
    this.clearSaveError();
    this.request = forkJoin({
      parties: this.api.parties(),
      loaded: id === null ? of(null) : this.api.quiz(id),
    }).subscribe({
      next: ({ parties, loaded }) => {
        this.userId.set(userId);
        this.openId = openId;
        this.parties.set(parties.parties);
        this.fill(loaded?.quiz ?? null);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        const problem = readProblem(error);
        if (problem.status === 401 || problem.status === 403) {
          this.deny(problem.status === 401 ? 'unauthenticated' : 'forbidden');
          this.auth.refresh(); // so the header shows it too
        } else if (problem.status === 404) this.state.set('not-found');
        else {
          this.error.set(genericMessage(problem));
          this.state.set('error');
        }
      },
    });
  }

  /** Gives up the unsaved changes; the button that calls it says so. */
  protected discardAndReload(): void {
    this.savedMessage.set('');
    this.load();
  }

  // ------------------------------------------------------------- questions

  /** The stored version of a question, or undefined for one that was just added. */
  protected stored(question: QuestionForm): AdminQuestion | undefined {
    const id = question.controls.id.value;
    return id === null ? undefined : this.quiz()?.questions.find((item) => item.id === id);
  }

  protected textChanged(question: QuestionForm): boolean {
    const stored = this.stored(question);
    return !!stored && stored.stanceCount > 0 && question.value.text?.trim() !== stored.text;
  }

  protected toggle(question: QuestionForm): void {
    const next = new Set(this.expanded());
    if (!next.delete(question)) next.add(question);
    this.expanded.set(next);
  }

  protected addQuestion(): void {
    const { questions } = this.form().controls;
    if (this.quiz()?.published || questions.length >= MAX_QUESTIONS) return;
    const question = questionForm();
    questions.push(question);
    questions.markAsDirty();
    this.expanded.update((open) => new Set(open).add(question));
    this.focus(`#question-${questions.length - 1}-text`);
  }

  protected move(index: number, step: -1 | 1): void {
    const { questions } = this.form().controls;
    const target = index + step;
    if (target < 0 || target >= questions.length) return;
    const question = questions.at(index);
    questions.removeAt(index);
    questions.insert(target, question);
    questions.markAsDirty();
    this.announcement.set(`Pytanie jest teraz na pozycji ${target + 1} z ${questions.length}.`);
    // The pressed button is disabled at either end, so focus then goes to the opposite one.
    const atEnd = target === 0 || target === questions.length - 1;
    const direction = atEnd ? (target === 0 ? 'down' : 'up') : step === -1 ? 'up' : 'down';
    this.focus(`#question-${target} [data-action="move-${direction}"]`);
  }

  protected askRemove(question: QuestionForm, index: number): void {
    if (this.quiz()?.published) return;
    this.removing.set(question);
    this.focus(`#question-${index} [data-action="confirm-remove"]`);
  }

  protected cancelRemove(index: number): void {
    this.removing.set(null);
    this.focus(`#question-${index} [data-action="remove"]`);
  }

  protected confirmRemove(index: number): void {
    const { questions } = this.form().controls;
    const id = questions.at(index).controls.id.value;
    if (id !== null) this.removedIds.push(id);
    questions.removeAt(index);
    questions.markAsDirty();
    this.removing.set(null);
    this.announcement.set(`Usunięto pytanie ${index + 1}. Liczba pytań: ${questions.length}.`);
    this.focus(
      index < questions.length
        ? `#question-${index} [data-action="toggle"]`
        : '[data-action="add-question"]',
    );
  }

  // --------------------------------------------------------------- saving

  /** Takes over the result of publishing or unpublishing; unsaved changes stay in the form. */
  protected publishingChanged(quiz: AdminQuiz): void {
    this.quiz.set(quiz);
    this.savedMessage.set('');
    this.removing.set(null); // not possible in a published quiz
    const { parties } = this.form().controls;
    if (quiz.published) parties.disable();
    else parties.enable();
    if (!this.auth.user()) this.auth.refresh(); // as after a save
  }

  protected save(): void {
    if (this.saving() || this.publishing()) return;
    const form = this.form();
    const stored = this.quiz();
    this.clearSaveError();
    this.savedMessage.set('');
    revalidate(form);
    if (form.invalid) return this.showInvalidFields();

    const input = toQuizInput(form, this.parties());
    this.saving.set(true);
    this.request = (
      stored
        ? this.api.save(
            stored.id,
            { ...input, version: stored.version, removedQuestionIds: this.removedIds },
            this.userId(),
          )
        : this.api.create(input, this.userId())
    ).subscribe({
      next: ({ quiz }) => {
        // The admin may have signed in again in another tab: let the header catch up.
        if (!this.auth.user()) this.auth.refresh();
        if (!stored) {
          form.markAsPristine(); // everything is stored, so leaving needs no question
          void this.router.navigate(['/admin/quizy', quiz.id], {
            replaceUrl: true,
            info: 'created',
          });
          return;
        }
        this.fill(quiz);
        this.saving.set(false);
        this.savedMessage.set(
          quiz.published ? 'Zapisano. Zmiany są już widoczne na stronie.' : 'Zapisano.',
        );
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const fieldErrors = readFieldErrors(error);
        if (fieldErrors.length > 0) {
          const rest = applyFieldErrors(form, fieldErrors);
          this.showInvalidFields();
          if (rest.some(({ path }) => path === 'questions')) {
            this.saveError.set(`Quiz może mieć najwyżej ${MAX_QUESTIONS} pytań.`);
          }
          return;
        }
        const problem = readProblem(error);
        this.saveError.set(saveMessage(problem, !stored));
        if (problem.status === 401 || problem.code === 'account_changed') this.remedy.set('login');
        else if (problem.code === 'quiz_changed') this.remedy.set('reload');
        else if (!stored && isUncertain(problem)) this.remedy.set('list');
      },
    });
  }

  /** The message for a field, or '' while it is fine or has not been visited yet. */
  protected errorOf(control: AbstractControl, max?: number): string {
    const reason: unknown = control.touched ? control.errors?.['reason'] : undefined;
    return typeof reason === 'string' ? fieldMessage(reason, max) : '';
  }

  /** Shows a stored quiz (or an empty form) as unchanged; open cards stay open. */
  private fill(quiz: AdminQuiz | null): void {
    const open = this.form().controls.questions.controls.map((item) => this.expanded().has(item));
    const form = quizForm(quiz, this.parties());
    this.quiz.set(quiz);
    this.form.set(form);
    this.expanded.set(new Set(form.controls.questions.controls.filter((_, index) => open[index])));
    this.removing.set(null);
    this.removedIds = [];
  }

  private showInvalidFields(): void {
    const form = this.form();
    form.markAllAsTouched();
    this.expanded.update(
      (open) => new Set([...open, ...form.controls.questions.controls.filter((q) => q.invalid)]),
    );
    this.saveError.set(INVALID_FIELDS);
    this.focus('[aria-invalid="true"]');
  }

  private clearSaveError(): void {
    this.saveError.set('');
    this.remedy.set(null);
  }

  private deny(reason: 'unauthenticated' | 'forbidden'): void {
    this.request?.unsubscribe();
    this.state.set(reason);
  }

  private focus(selector: string): void {
    afterNextRender(
      { read: () => this.page.querySelector<HTMLElement>(selector)?.focus() },
      { injector: this.injector },
    );
  }
}
