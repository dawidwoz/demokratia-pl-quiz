import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EFFECTIVE_DATE, LEGAL_REVIEWED, PRIVACY_CONTACT, TERMS_VERSION } from '../legal.config';
import { Banners } from '../../ui/banners/banners';

@Component({
  selector: 'app-terms',
  imports: [Banners, RouterLink],
  templateUrl: './terms.html',
})
export class Terms {
  protected readonly contact = PRIVACY_CONTACT;
  protected readonly effectiveDate = EFFECTIVE_DATE;
  protected readonly version = TERMS_VERSION;
  /**
   * True once the owner approved the text; hides the "wersja robocza" banner. Tests may set it. Not an
   * input: the router would overwrite it with undefined or with a value from the address.
   */
  readonly reviewed = signal(LEGAL_REVIEWED);
}
