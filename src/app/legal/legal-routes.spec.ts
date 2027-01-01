import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../app.routes';
import { LEGAL_REVIEWED } from './legal.config';

// The router of the app, as in app.config.ts: withComponentInputBinding() writes to every input of a
// routed component, also undefined when the address has no such parameter.
describe('legal pages opened by their address', () => {
  const banner = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    expect(harness.routeNativeElement?.querySelector('h1')).not.toBeNull();
    return harness.routeNativeElement?.querySelector('[data-testid="draft-banner"]') ?? null;
  };

  for (const path of ['/regulamin', '/polityka-prywatnosci']) {
    it(`${path} shows the draft banner only while the texts are not reviewed`, async () => {
      expect((await banner(path)) !== null).toBe(!LEGAL_REVIEWED);
    });

    it(`${path} does not let the address decide about the banner`, async () => {
      const value = LEGAL_REVIEWED ? '' : 'true';
      expect((await banner(`${path}?reviewed=${value}`)) !== null).toBe(!LEGAL_REVIEWED);
    });
  }
});
