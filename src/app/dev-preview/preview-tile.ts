import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';

import { AuthState } from '../auth/auth-state';
import { QuizApi } from '../quiz-api';
import { QuizRun } from '../quiz-run/quiz-run';
import { ResultsApi } from '../results-api';
import { ResultImageSaver } from '../ui/result-image/result-image-saver';
import { PreviewBackend } from './preview-backend';
import { PreviewImageSaver } from './preview-image-saver';
import { Scenario } from './scenarios';

/** The real QuizRun on a faked backend, clicked through to the state the scenario names. */
@Component({
  selector: 'app-preview-tile',
  imports: [QuizRun],
  template: `
    <h2>{{ scenario().title }}</h2>
    @if (stuckAt(); as selector) {
      <p class="notice error" role="alert">Podgląd nie doszedł do tego stanu: {{ selector }}</p>
    }
    <app-quiz-run id="1" />
  `,
  styleUrl: './preview-tile.scss',
  // While it plays, a tile must not pull the focus and the scroll position of the whole page to itself.
  host: { '[inert]': 'playing()' },
  providers: [
    PreviewBackend,
    { provide: QuizApi, useExisting: PreviewBackend },
    { provide: ResultsApi, useExisting: PreviewBackend },
    { provide: AuthState, useExisting: PreviewBackend },
    PreviewImageSaver,
    { provide: ResultImageSaver, useExisting: PreviewImageSaver },
  ],
})
export class PreviewTile implements OnInit {
  readonly scenario = input.required<Scenario>();

  /** The selector that never became clickable, so a renamed button does not fail silently. */
  protected readonly stuckAt = signal<string | null>(null);

  protected readonly playing = signal(true);

  private readonly backend = inject(PreviewBackend);
  private readonly imageSaver = inject(PreviewImageSaver);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    afterNextRender(async () => {
      await this.play();
      await new Promise((resolve) => setTimeout(resolve, 50)); // the last click still has to render
      this.playing.set(false);
    });
  }

  // Runs before the child QuizRun is created, so its first request already meets this scenario.
  ngOnInit(): void {
    this.backend.use(this.scenario());
    this.imageSaver.use(this.scenario());
  }

  private async play(): Promise<void> {
    for (const selector of this.scenario().clicks ?? []) {
      const target = await this.clickable(selector);
      if (this.destroyed) return;
      if (!target) {
        this.stuckAt.set(selector);
        return;
      }
      target.click();
    }
  }

  private async clickable(selector: string): Promise<HTMLElement | null> {
    for (let attempt = 0; attempt < 100 && !this.destroyed; attempt++) {
      const target = this.host.querySelector<HTMLElement>(selector);
      if (target && !target.matches(':disabled')) return target;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return null;
  }
}
