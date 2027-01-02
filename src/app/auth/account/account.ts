import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  OUTCOME_UNKNOWN,
  deleteAccountMessage,
  isOutcomeUnknown,
  readProblem,
} from '../auth-messages';
import { AuthState } from '../auth-state';
import { AuthUser } from '../auth.models';
import { Banners } from '../../ui/banners/banners';

/**
 * "Twoje konto": the signed-in user deletes their own account, with all saved results, after entering the
 * password again. The page follows the signed-in user, except while a deletion is running: the account may
 * already be gone for the server, so "signed out" can arrive before the answer that says it was deleted.
 */
@Component({
  selector: 'app-account',
  imports: [Banners, ReactiveFormsModule, RouterLink],
  templateUrl: './account.html',
})
export class Account {
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private destroyed = false;
  protected readonly auth = inject(AuthState);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    password: ['', Validators.required],
  });

  /** The account the page shows, and the only one it will ask to delete. */
  protected readonly shown = signal<AuthUser | null>(null);
  protected readonly submitting = signal(false);
  protected readonly deleted = signal(false);
  /** About the last attempt; goes away when another user is shown. */
  protected readonly error = signal<string | null>(null);
  /** About the session or the outcome; stays when the page switches to another user or to signed out. */
  protected readonly notice = signal<string | null>(null);
  /**
   * An answer was lost, so the shown account may or may not exist any more. Kept until the server answers
   * clearly or another user is shown: a retry for a deleted account gets 401, like an ended session.
   */
  protected readonly outcomeUnknown = signal(false);

  constructor() {
    effect(() => {
      const user = this.auth.user();
      if (!this.submitting()) untracked(() => this.show(user));
    });
    // A running deletion is not cancelled: it may already have happened, and AuthState must learn of it.
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected submit(): void {
    const user = this.shown();
    if (!user || this.submitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { password } = this.form.getRawValue();
    this.error.set(null);
    this.notice.set(null);
    this.submitting.set(true);
    this.auth.deleteAccount(password, user.id).subscribe({
      next: () => {
        this.form.reset();
        this.deleted.set(true);
        this.submitting.set(false);
        this.focus('h1');
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private fail(error: unknown): void {
    const problem = readProblem(error);
    const maybeDeleted =
      isOutcomeUnknown(problem) || (problem.status === 401 && this.outcomeUnknown());
    const message = maybeDeleted ? OUTCOME_UNKNOWN : deleteAccountMessage(problem);
    this.outcomeUnknown.set(maybeDeleted);
    this.form.reset();
    this.submitting.set(false);
    if (problem.status === 401 || problem.code === 'account_changed') {
      this.notice.set(message);
      this.auth.refresh(); // the page then follows whoever is signed in now
    } else if (isOutcomeUnknown(problem)) {
      this.notice.set(message);
      this.auth.recheck();
    } else {
      this.error.set(message);
      if (problem.code === 'wrong_password') this.focus('#account-password');
    }
  }

  private show(user: AuthUser | null): void {
    if (user?.id !== this.shown()?.id) {
      this.form.reset();
      this.error.set(null);
      if (user) this.outcomeUnknown.set(false);
    }
    this.shown.set(user);
  }

  private focus(selector: string): void {
    if (this.destroyed) return;
    afterNextRender(
      { read: () => this.page.querySelector<HTMLElement>(selector)?.focus() },
      { injector: this.injector },
    );
  }
}
