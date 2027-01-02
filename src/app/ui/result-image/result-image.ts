import {
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { PartyResult } from '../../quiz.models';
import { resultImageContent } from './result-image-content';
import { ResultImageSaver } from './result-image-saver';

/** How the last export ended; null once a new one starts. */
export type ImageOutcome = 'done' | 'failed' | null;

let instances = 0;

/**
 * "Pobierz obraz": downloads the result shown as a PNG. Works without an account, because everything on
 * the image is already on the page. The sentence under the button says what the file may reveal. The page
 * shows the outcome among its banners.
 */
@Component({
  selector: 'app-result-image',
  templateUrl: './result-image.html',
  styleUrl: './result-image.scss',
})
export class ResultImage {
  private readonly saver = inject(ResultImageSaver);
  private destroyed = false;

  readonly quizTitle = input.required<string>();
  readonly parties = input.required<PartyResult[]>();
  /** Number of questions the user answered, out of `total`. */
  readonly answered = input.required<number>();
  readonly total = input.required<number>();
  /** When the result was computed, or saved for a saved result. */
  readonly date = input.required<Date | string>();
  readonly saved = input(false);
  readonly isSample = input(false);

  readonly outcome = output<ImageOutcome>();

  /** Unique on the page: the developer preview shows many results at once. */
  protected readonly hintId = `result-image-hint-${++instances}`;

  private readonly content = computed(() =>
    resultImageContent({
      quizTitle: this.quizTitle(),
      parties: this.parties(),
      answered: this.answered(),
      total: this.total(),
      date: this.date(),
      saved: this.saved(),
      isSample: this.isSample(),
    }),
  );
  /** Starts over when another result is shown. */
  protected readonly working = linkedSignal<unknown, boolean>({
    source: this.content,
    computation: () => false,
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async save(): Promise<void> {
    if (this.working()) return;
    const content = this.content();
    // The result may be gone by the time its image is ready, for example after signing out.
    const gone = () => this.destroyed || this.content() !== content;
    this.working.set(true);
    this.outcome.emit(null);
    try {
      const image = await this.saver.create(content);
      if (gone()) return;
      this.saver.download(image);
      this.finish('done');
    } catch {
      if (!gone()) this.finish('failed');
    }
  }

  private finish(outcome: ImageOutcome): void {
    this.working.set(false);
    this.outcome.emit(outcome);
  }
}
