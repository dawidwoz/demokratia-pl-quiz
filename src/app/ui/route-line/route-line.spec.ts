import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RouteLine } from './route-line';

describe('RouteLine', () => {
  let fixture: ComponentFixture<RouteLine>;
  let el: HTMLElement;
  const at = () => Number(el.style.getPropertyValue('--at'));

  beforeEach(() => {
    fixture = TestBed.createComponent(RouteLine);
    el = fixture.nativeElement;
  });

  const show = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  it('places the point by value, and never beyond either end', () => {
    for (const [value, expected] of [
      [0, 0],
      [63, 0.63],
      [100, 1],
      [-5, 0],
      [120, 1],
    ]) {
      show({ value });
      expect(at()).toBe(expected);
    }
  });

  it('is an image with a name when it has a label', () => {
    show({ value: 63, label: 'Partia A: 63% zgodności' });
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Partia A: 63% zgodności');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
  });

  it('is hidden from screen readers without a label', () => {
    show({ value: 63 });
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
  });

  it('moves smoothly only when asked to', () => {
    show({ value: 63 });
    expect(el.classList.contains('animated')).toBe(false);
    show({ animated: true });
    expect(el.classList.contains('animated')).toBe(true);
  });
});
