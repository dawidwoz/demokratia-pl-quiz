import { TestBed } from '@angular/core/testing';

import { Logo } from './logo';
import { LOGO_MARK } from './logo-mark';

describe('Logo', () => {
  it('draws the shared mark and stays hidden from screen readers', () => {
    const fixture = TestBed.createComponent(Logo);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const attributes = (selector: string, ...names: string[]) =>
      names.map((name) => el.querySelector(selector)?.getAttribute(name));

    const { size, route, ring, start } = LOGO_MARK;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(attributes('svg', 'viewBox')).toEqual([`0 0 ${size} ${size}`]);
    expect(attributes('path', 'd', 'stroke-width')).toEqual([route.d, `${route.width}`]);
    expect(attributes('circle.line', 'cx', 'cy', 'r', 'stroke-width')).toEqual(
      [ring.x, ring.y, ring.radius, ring.width].map(String),
    );
    expect(attributes('circle.start', 'cx', 'cy', 'r')).toEqual(
      [start.x, start.y, start.radius].map(String),
    );
  });
});
