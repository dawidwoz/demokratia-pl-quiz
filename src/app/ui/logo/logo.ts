import { Component } from '@angular/core';

import { LOGO_MARK } from './logo-mark';

/**
 * The logo mark. Decoration only: the name of the service has to stand next to it as text. The parent sets
 * its `width` and `color`.
 */
@Component({
  selector: 'app-logo',
  templateUrl: './logo.html',
  styleUrl: './logo.scss',
  host: { 'aria-hidden': 'true' },
})
export class Logo {
  protected readonly mark = LOGO_MARK;
  protected readonly viewBox = `0 0 ${LOGO_MARK.size} ${LOGO_MARK.size}`;
}
