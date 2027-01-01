import { Component } from '@angular/core';

import { PreviewTile } from './preview-tile';
import { SCENARIOS } from './scenarios';

/**
 * Every state of the quiz view on one page, for checking the look (`/dev/podglad`, `ng serve` only: the
 * route exists in environment.development.ts). Works without the API.
 */
@Component({
  selector: 'app-dev-preview',
  imports: [PreviewTile],
  templateUrl: './dev-preview.html',
  styleUrl: './dev-preview.scss',
})
export class DevPreview {
  protected readonly scenarios = SCENARIOS;
}
