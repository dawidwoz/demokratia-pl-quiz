import { FormControl } from '@angular/forms';

import { url } from './form-fields';

describe('url', () => {
  // Keep these cases equal to those of checkUrl in api/test/quiz-rules.test.js.
  it('accepts a full http(s) address or none', () => {
    for (const value of ['', 'https://sejm.gov.pl/a', 'http://x.pl', ' HTTPS://x.pl ']) {
      expect(url(new FormControl(value)), value).toBeNull();
    }
  });

  it('refuses anything else, also an address without slashes: as a link it stays on our site', () => {
    for (const value of [
      'sejm.gov.pl',
      'https:sejm.gov.pl/x',
      'https:/sejm.gov.pl/x',
      'https://',
      'javascript:alert(1)',
      'ftp://x.pl',
    ]) {
      expect(url(new FormControl(value)), value).toEqual({ reason: 'invalid_url' });
    }
  });
});
