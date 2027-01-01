import { Component, input } from '@angular/core';

import { PartyResult } from '../../quiz.models';
import { RouteLine } from '../route-line/route-line';

/**
 * The parties of a result in one card, in the order given. Every party looks the same: no party
 * colours and no highlighted first place.
 */
@Component({
  selector: 'app-party-results',
  imports: [RouteLine],
  templateUrl: './party-results.html',
  styleUrl: './party-results.scss',
})
export class PartyResults {
  readonly parties = input.required<PartyResult[]>();
  /** Number of questions the user answered. */
  readonly answered = input.required<number>();
  /** A saved result speaks about the past: the parties' stances may have changed since. */
  readonly saved = input(false);
}
