import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Banners } from './banners';

@Component({
  imports: [Banners],
  template: `
    <app-banners>
      @if (error()) {
        <p class="notice error" role="alert">Błąd</p>
      }
      @if (note()) {
        <p class="notice">Informacja</p>
      }
    </app-banners>
    <input aria-invalid="true" />
  `,
})
class Page {
  readonly error = signal(false);
  readonly note = signal(false);
}

describe('Banners', () => {
  let fixture: ComponentFixture<Page>;
  let el: HTMLElement;
  const scroll = vi.fn();

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve)); // the observer answers after the change
  };

  beforeEach(async () => {
    scroll.mockClear();
    fixture = TestBed.createComponent(Page);
    el = fixture.nativeElement;
    document.body.append(el); // so that the field can take the focus
    fixture.detectChanges();
    el.querySelector('app-banners')!.scrollIntoView = scroll; // jsdom has none
    await settle();
  });

  it('scrolls to a new alert', async () => {
    fixture.componentInstance.error.set(true);
    await settle();
    expect(el.querySelector('app-banners [role="alert"]')).not.toBeNull();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  });

  it('does not scroll to a standing note', async () => {
    fixture.componentInstance.note.set(true);
    await settle();
    expect(el.querySelector('app-banners .notice')).not.toBeNull();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('does not scroll away from a wrong field the page has just focused', async () => {
    el.querySelector('input')!.focus();
    fixture.componentInstance.error.set(true);
    await settle();
    expect(scroll).not.toHaveBeenCalled();
  });
});
