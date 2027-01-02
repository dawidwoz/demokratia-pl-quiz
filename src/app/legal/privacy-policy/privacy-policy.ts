import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  CONTROLLER_NAME,
  EFFECTIVE_DATE,
  LEGAL_REVIEWED,
  PRIVACY_CONTACT,
  TERMS_VERSION,
} from '../legal.config';
import { Banners } from '../../ui/banners/banners';

@Component({
  selector: 'app-privacy-policy',
  imports: [Banners, RouterLink],
  templateUrl: './privacy-policy.html',
})
export class PrivacyPolicy {
  protected readonly controller = CONTROLLER_NAME;
  protected readonly contact = PRIVACY_CONTACT;
  protected readonly effectiveDate = EFFECTIVE_DATE;
  protected readonly version = TERMS_VERSION;
  /**
   * True once the owner approved the text; hides the "wersja robocza" banner. Tests may set it. Not an
   * input: the router would overwrite it with undefined or with a value from the address.
   */
  readonly reviewed = signal(LEGAL_REVIEWED);
}
