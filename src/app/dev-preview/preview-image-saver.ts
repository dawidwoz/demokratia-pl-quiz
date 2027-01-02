import { Injectable } from '@angular/core';

import { ResultImageContent } from '../ui/result-image/result-image-content';
import { ResultImageSaver } from '../ui/result-image/result-image-saver';
import { Scenario } from './scenarios';

/** The real image export, unless the scenario of the tile asks for one that never ends or fails. */
@Injectable()
export class PreviewImageSaver extends ResultImageSaver {
  private reply: Scenario['image'];

  use(scenario: Scenario): void {
    this.reply = scenario.image;
  }

  override create(content: ResultImageContent): Promise<Blob> {
    if (this.reply === 'pending') return new Promise(() => undefined);
    if (this.reply === 'fail') return Promise.reject(new Error('preview'));
    return super.create(content);
  }
}
