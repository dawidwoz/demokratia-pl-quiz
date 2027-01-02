import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { readProblem } from '../../auth/auth-messages';
import { Party } from '../../quiz.models';
import { AdminApi } from '../admin-api';
import { problemMessage, publishMessage, readPublishProblems } from '../admin-messages';
import { AdminQuiz } from '../admin.models';

/** Says what the stored quiz still lacks, and publishes or unpublishes it. Never touches the form. */
@Component({
  selector: 'app-publish-panel',
  imports: [RouterLink],
  templateUrl: './publish-panel.html',
  styleUrl: './publish-panel.scss',
})
export class PublishPanel {
  private readonly api = inject(AdminApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly panel: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** As last stored. */
  readonly quiz = input.required<AdminQuiz>();
  readonly parties = input.required<Party[]>();
  readonly userId = input.required<number>();
  /** The form has changes that are not stored, so publishing would not include them. */
  readonly unsaved = input.required<boolean>();
  /** A save is running. */
  readonly saving = input.required<boolean>();
  /** True while this panel's own request runs. */
  readonly busy = model(false);
  /** Why the last attempt failed; the page shows it among its banners. */
  readonly error = model('');
  /** The quiz as the server returned it. */
  readonly changed = output<AdminQuiz>();

  protected readonly problems = computed(() =>
    this.quiz().problems.map((problem) => problemMessage(problem, this.quiz(), this.parties())),
  );
  /** Stances are entered on their own page (quiz-stances). */
  protected readonly lacksStances = computed(() =>
    this.quiz().problems.some(({ code }) => code.endsWith('_without_stance')),
  );
  protected readonly confirming = signal(false);
  /** Whether unpublishing leaves the site without any quiz; null when that could not be checked. */
  protected readonly onlyPublished = signal<boolean | null>(null);
  protected readonly message = signal('');

  protected publish(): void {
    if (this.quiz().problems.length > 0 || this.unsaved()) return;
    this.send(true);
  }

  /** First step: finds out what unpublishing would do before asking. */
  protected askUnpublish(): void {
    if (this.busy() || this.saving()) return;
    this.start();
    this.api
      .quizzes()
      .pipe(
        map(({ quizzes }) => !quizzes.some((item) => item.published && item.id !== this.quiz().id)),
        catchError(() => of(null)), // the warning then says "if"
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((only) => {
        this.busy.set(false);
        this.onlyPublished.set(only);
        this.confirming.set(true);
        this.focus('[data-action="confirm-unpublish"]');
      });
  }

  protected cancelUnpublish(): void {
    this.confirming.set(false);
    this.focus('[data-action="unpublish"]');
  }

  protected confirmUnpublish(): void {
    this.send(false);
  }

  private send(published: boolean): void {
    if (this.busy() || this.saving()) return;
    this.start();
    const quiz = this.quiz();
    this.api
      .setPublished(quiz.id, published, quiz.version, this.userId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.busy.set(false);
          this.confirming.set(false);
          this.changed.emit(response.quiz);
          this.message.set(
            published
              ? 'Opublikowano. Quiz jest już widoczny na stronie.'
              : 'Wycofano. Quizu nie widać już na stronie.',
          );
          this.focus('h2'); // the pressed button is gone
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(publishMessage(readProblem(error)));
          const problems = readPublishProblems(error);
          if (problems.length > 0) this.changed.emit({ ...quiz, problems });
        },
      });
  }

  private start(): void {
    this.busy.set(true);
    this.message.set('');
    this.error.set('');
  }

  private focus(selector: string): void {
    afterNextRender(
      { read: () => this.panel.querySelector<HTMLElement>(selector)?.focus() },
      { injector: this.injector },
    );
  }
}
