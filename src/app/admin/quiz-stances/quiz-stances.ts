import { DatePipe, NgTemplateOutlet } from '@angular/common';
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
  signal,
  untracked,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../../auth/auth-messages';
import { AuthState } from '../../auth/auth-state';
import { ANSWER_LABELS, Answer } from '../../quiz.models';
import { AdminApi } from '../admin-api';
import { AdminDenied } from '../admin-denied';
import {
  INVALID_FIELDS,
  LIMITS,
  problemMessage,
  readFieldErrors,
  readPublishProblems,
  saveMessage,
} from '../admin-messages';
import { AdminPositionsResponse } from '../admin.models';
import { errorOf } from '../form-fields';
import { HasUnsavedChanges } from '../unsaved-changes.guard';
import {
  StancesForm,
  applyStanceErrors,
  revalidateStances,
  stancesForm,
  toPositions,
} from './stances-form';
import { Banners } from '../../ui/banners/banners';

type State = 'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'not-found' | 'error';

/**
 * Edits the party stances of a quiz, one question at a time; each save stores one question.
 *
 * As in the quiz editor, the open page keeps the user id it was loaded with and does not follow
 * AuthState, so an expired session never costs the admin their changes. They live in memory only.
 *
 * Every party looks the same and none is marked as missing: "no stance" is also a valid answer.
 */
@Component({
  selector: 'app-quiz-stances',
  imports: [Banners, AdminDenied, DatePipe, NgTemplateOutlet, ReactiveFormsModule, RouterLink],
  templateUrl: './quiz-stances.html',
  styleUrls: ['../question-cards.scss', './quiz-stances.scss'],
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
})
export class QuizStances implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthState);
  private readonly injector = inject(Injector);
  private readonly page: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private request: Subscription | null = null;
  /** The `id` the loaded page belongs to; meaningful only in the 'ready' state. */
  private loadedId: string | undefined;
  /** Whose session the page was loaded with. */
  private userId = 0;

  /** Route parameter (bound via withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly limits = LIMITS;
  protected readonly errorOf = errorOf;
  protected readonly options = Object.entries(ANSWER_LABELS) as [Answer, string][];
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  /** As last stored. */
  protected readonly data = signal<AdminPositionsResponse | null>(null);
  /** The question being edited, and its form; both null while all are closed. */
  protected readonly openId = signal<number | null>(null);
  protected readonly form = signal<StancesForm | null>(null);
  /** For each question, the parties that have a stored stance on it. */
  protected readonly storedParties = computed(() => {
    const byQuestion = new Map<number, Set<number>>();
    for (const { questionId, partyId } of this.data()?.positions ?? []) {
      byQuestion.set(questionId, (byQuestion.get(questionId) ?? new Set()).add(partyId));
    }
    return byQuestion;
  });
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  /** What a refused save would have left without any stance. */
  protected readonly saveProblems = signal<string[]>([]);
  /** Which way out to offer next to the save error. */
  protected readonly remedy = signal<'login' | 'reload' | null>(null);
  protected readonly savedMessage = signal('');

  constructor() {
    effect(() => {
      const id = this.id();
      const ready = this.auth.ready();
      const user = this.auth.user();
      untracked(() => {
        if (!ready || (this.state() === 'ready' && this.loadedId === id)) return;
        if (user?.role === 'admin') this.load();
        else this.deny(user ? 'forbidden' : 'unauthenticated');
      });
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  hasUnsavedChanges(): boolean {
    return this.state() === 'ready' && !!this.form()?.dirty;
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected load(): void {
    this.request?.unsubscribe();
    // While the page is open the header may have lost the session; the API decides either way.
    const userId = this.auth.user()?.id ?? this.userId;
    const loadedId = this.id();
    const id = Number(loadedId);
    if (!(Number.isInteger(id) && id > 0)) {
      this.state.set('not-found');
      return;
    }
    this.state.set('loading');
    this.saving.set(false);
    this.data.set(null);
    this.clearMessages();
    this.request = this.api.positions(id).subscribe({
      next: (data) => {
        this.userId = userId;
        this.loadedId = loadedId;
        this.show(data);
        this.state.set('ready');
        // Only after a reload is a question still open; its button was gone while loading.
        if (this.openId() !== null) this.focus('[aria-expanded="true"]');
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

  /** Opens a question and closes the one that was open, or closes this one. */
  protected toggle(questionId: number): void {
    if (this.saving()) return;
    if (
      this.hasUnsavedChanges() &&
      !window.confirm('Masz niezapisane zmiany w otwartym pytaniu. Zamknąć je i odrzucić zmiany?')
    ) {
      return;
    }
    this.clearMessages();
    this.openId.update((open) => (open === questionId ? null : questionId));
    this.fillForm();
    if (this.openId() !== null) this.scrollToOpen();
  }

  protected save(): void {
    const data = this.data();
    const questionId = this.openId();
    const form = this.form();
    if (this.saving() || !data || questionId === null || !form) return;
    this.clearMessages();
    revalidateStances(form);
    if (form.invalid) return this.showInvalidFields(form);

    const stored = this.storedParties().get(questionId) ?? new Set();
    const update = { version: data.quiz.version, ...toPositions(form, data.parties, stored) };
    this.saving.set(true);
    this.request = this.api.savePositions(data.quiz.id, questionId, update, this.userId).subscribe({
      next: (saved) => {
        // The admin may have signed in again in another tab: let the header catch up.
        if (!this.auth.user()) this.auth.refresh();
        this.saving.set(false);
        this.show(saved);
        this.savedMessage.set(
          saved.quiz.published ? 'Zapisano. Zmiany są już widoczne na stronie.' : 'Zapisano.',
        );
      },
      error: (error: unknown) => {
        this.saving.set(false);
        if (applyStanceErrors(form, readFieldErrors(error)).length === 0 && form.invalid) {
          this.showInvalidFields(form);
          return;
        }
        const problem = readProblem(error);
        this.saveError.set(saveMessage(problem));
        this.saveProblems.set(
          readPublishProblems(error).map((item) => problemMessage(item, data.quiz, data.parties)),
        );
        if (problem.status === 401 || problem.code === 'account_changed') {
          this.remedy.set('login');
        } else if (problem.code === 'quiz_changed') this.remedy.set('reload');
      },
    });
  }

  /** Shows what is stored; the open question stays open if it still exists. */
  private show(data: AdminPositionsResponse): void {
    this.data.set(data);
    this.fillForm();
  }

  private fillForm(): void {
    const data = this.data();
    const question = data?.quiz.questions.find(({ id }) => id === this.openId());
    if (!data || !question) {
      this.openId.set(null);
      this.form.set(null);
      return;
    }
    const positions = data.positions.filter(({ questionId }) => questionId === question.id);
    this.form.set(stancesForm(question, data.parties, positions));
  }

  private showInvalidFields(form: StancesForm): void {
    form.markAllAsTouched();
    this.saveError.set(INVALID_FIELDS);
    this.focus('[aria-invalid="true"]');
  }

  private clearMessages(): void {
    this.saveError.set('');
    this.saveProblems.set([]);
    this.remedy.set(null);
    this.savedMessage.set('');
  }

  private deny(reason: 'unauthenticated' | 'forbidden'): void {
    this.request?.unsubscribe();
    this.state.set(reason);
  }

  /** A long question closing above would otherwise push the one just opened off the screen. */
  private scrollToOpen(): void {
    afterNextRender(
      {
        read: () =>
          this.page.querySelector('[aria-expanded="true"]')?.scrollIntoView?.({ block: 'nearest' }), // jsdom has no scrollIntoView
      },
      { injector: this.injector },
    );
  }

  private focus(selector: string): void {
    afterNextRender(
      { read: () => this.page.querySelector<HTMLElement>(selector)?.focus() },
      { injector: this.injector },
    );
  }
}
