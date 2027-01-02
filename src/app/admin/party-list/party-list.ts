import { NgTemplateOutlet } from '@angular/common';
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
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';

import { genericMessage, readProblem } from '../../auth/auth-messages';
import { AuthState } from '../../auth/auth-state';
import { Party } from '../../quiz.models';
import { AdminApi } from '../admin-api';
import { AdminDenied } from '../admin-denied';
import { LIMITS, partyMessage, readFieldErrors } from '../admin-messages';
import { AdminPartyResponse } from '../admin.models';
import { errorOf, field, revalidateControls, setServerError, text } from '../form-fields';
import { HasUnsavedChanges } from '../unsaved-changes.guard';

type State = 'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'error';

const nameForm = (name = '') => new FormGroup({ name: field(name, text(LIMITS.partyName)) });
type NameForm = ReturnType<typeof nameForm>;

/**
 * Lists the parties, which all quizzes share, and adds or renames one. There is no deleting: it would
 * delete the party's stances in every quiz.
 *
 * As in the quiz editor, the open page keeps the user id it was loaded with and does not follow AuthState.
 */
@Component({
  selector: 'app-party-list',
  imports: [AdminDenied, NgTemplateOutlet, ReactiveFormsModule, RouterLink],
  templateUrl: './party-list.html',
  styleUrl: './party-list.scss',
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
})
export class PartyList implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly auth = inject(AuthState);
  private readonly injector = inject(Injector);
  private readonly page: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private request: Subscription | null = null;
  /** Whose session the page was loaded with. */
  private userId = 0;

  protected readonly limits = LIMITS;
  protected readonly errorOf = errorOf;
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  /** By id. */
  protected readonly parties = signal<Party[]>([]);
  protected readonly addForm = nameForm();
  /** Whether adding was tried since the last success: until then an empty field is no mistake. */
  private readonly addTried = signal(false);
  /** The party being renamed, as stored, and its form. */
  protected readonly renaming = signal<{ party: Party; form: NameForm } | null>(null);
  /** Which form waits for the server. */
  protected readonly saving = signal<'add' | 'rename' | null>(null);
  /** Shown at the form that was sent. */
  protected readonly saveError = signal<{
    at: 'add' | 'rename';
    message: string;
    login: boolean;
  } | null>(null);
  protected readonly savedMessage = signal('');

  constructor() {
    effect(() => {
      const ready = this.auth.ready();
      const user = this.auth.user();
      untracked(() => {
        if (!ready || this.state() === 'ready') return;
        if (user?.role === 'admin') this.load();
        else this.deny(user ? 'forbidden' : 'unauthenticated');
      });
    });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  hasUnsavedChanges(): boolean {
    if (this.state() !== 'ready') return false;
    return this.addForm.controls.name.value.trim() !== '' || this.renameChanged();
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected load(): void {
    this.request?.unsubscribe();
    const userId = this.auth.user()?.id ?? this.userId;
    this.state.set('loading');
    this.request = this.api.parties().subscribe({
      next: ({ parties }) => {
        this.userId = userId;
        this.parties.set(parties);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        const problem = readProblem(error);
        if (problem.status === 401 || problem.status === 403) {
          this.deny(problem.status === 401 ? 'unauthenticated' : 'forbidden');
          this.auth.refresh(); // so the header shows it too
        } else {
          this.error.set(genericMessage(problem));
          this.state.set('error');
        }
      },
    });
  }

  protected addError(): string {
    const { name } = this.addForm.controls;
    return this.addTried() || name.value.trim() !== '' ? errorOf(name, LIMITS.partyName) : '';
  }

  protected add(): void {
    this.addTried.set(true);
    this.send(
      'add',
      this.addForm,
      (name) => this.api.createParty(name, this.userId),
      (party) => {
        this.parties.update((parties) => [...parties, party]);
        this.addForm.reset();
        this.addTried.set(false);
        this.savedMessage.set(`Dodano partię ${party.name}. Można ją już wybrać w edycji quizu.`);
        this.focus('#new-party'); // ready for the next one
      },
    );
  }

  /** Opens the form of one party; only one is open at a time. */
  protected startRename(party: Party): void {
    if (this.saving()) return;
    if (
      this.renameChanged() &&
      !window.confirm('Masz niezapisaną zmianę nazwy innej partii. Odrzucić ją?')
    ) {
      return;
    }
    this.clearMessages();
    this.renaming.set({ party, form: nameForm(party.name) });
    this.focus('#rename-party');
  }

  protected cancelRename(): void {
    const id = this.renaming()?.party.id;
    if (this.saving() || id === undefined) return;
    this.clearMessages();
    this.closeRename(id);
  }

  protected rename(): void {
    const open = this.renaming();
    if (!open) return;
    const { id } = open.party;
    this.send(
      'rename',
      open.form,
      (name) => this.api.renameParty(id, name, this.userId),
      (party) => {
        this.parties.update((parties) => parties.map((item) => (item.id === id ? party : item)));
        this.savedMessage.set(`Zapisano nazwę ${party.name}. Widać ją już we wszystkich quizach.`);
        this.closeRename(id);
      },
    );
  }

  private renameChanged(): boolean {
    const open = this.renaming();
    return !!open && open.form.controls.name.value.trim() !== open.party.name;
  }

  private closeRename(id: number): void {
    this.renaming.set(null);
    this.focus(`#party-${id} [data-action="rename"]`);
  }

  private send(
    at: 'add' | 'rename',
    form: NameForm,
    request: (name: string) => Observable<AdminPartyResponse>,
    saved: (party: Party) => void,
  ): void {
    if (this.saving()) return;
    const { name } = form.controls;
    this.clearMessages();
    revalidateControls([name]); // drops the server's answer to the previous try
    const showInvalid = () => {
      name.markAsTouched();
      this.focus(at === 'add' ? '#new-party' : '#rename-party'); // both may be marked
    };
    if (form.invalid) return showInvalid();

    this.saving.set(at);
    this.request = request(name.value.trim()).subscribe({
      next: ({ party }) => {
        // The admin may have signed in again in another tab: let the header catch up.
        if (!this.auth.user()) this.auth.refresh();
        this.saving.set(null);
        saved(party);
      },
      error: (error: unknown) => {
        this.saving.set(null);
        const fieldError = readFieldErrors(error).find(({ path }) => path === 'name');
        if (fieldError) {
          setServerError(name, fieldError.reason);
          showInvalid();
          return;
        }
        const problem = readProblem(error);
        const login = problem.status === 401 || problem.code === 'account_changed';
        this.saveError.set({ at, message: partyMessage(problem, at === 'add'), login });
      },
    });
  }

  private clearMessages(): void {
    this.saveError.set(null);
    this.savedMessage.set('');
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
