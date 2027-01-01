import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PartyResult } from '../../quiz.models';
import { PartyResults } from './party-results';

const parties: PartyResult[] = [
  { id: 4, name: 'Delta', percent: 63, counted: 8 },
  { id: 2, name: 'Beta', percent: 63, counted: 5 },
  { id: 1, name: 'Alfa', percent: 0, counted: 8 },
  { id: 3, name: 'Gamma', percent: null, counted: 0 },
];

describe('PartyResults', () => {
  let fixture: ComponentFixture<PartyResults>;
  let el: HTMLElement;
  const rows = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="party"]'));

  beforeEach(() => {
    fixture = TestBed.createComponent(PartyResults);
    el = fixture.nativeElement;
    fixture.componentRef.setInput('parties', parties);
    fixture.componentRef.setInput('answered', 8);
    fixture.detectChanges();
  });

  it('keeps the order it was given, also for a tie', () => {
    expect(rows().map((row) => row.querySelector('strong')?.textContent)).toEqual([
      'Delta',
      'Beta',
      'Alfa',
      'Gamma',
    ]);
  });

  it('shows the percent, what it is based on and a named route, 0% included', () => {
    expect(rows()[1].textContent).toContain('63%');
    expect(rows()[1].textContent).toContain('na podstawie 5 z 8 pytań');
    expect(rows()[2].textContent).toContain('0%');
    const labels = rows().map((row) =>
      row.querySelector('[role="img"]')?.getAttribute('aria-label'),
    );
    expect(labels).toEqual([
      'Delta: 63% zgodności',
      'Beta: 63% zgodności',
      'Alfa: 0% zgodności',
      undefined,
    ]);
  });

  it('marks up every party with data the same way: no highlighted winner, no animation', () => {
    const look = (row: HTMLElement) => [
      row.className,
      ...Array.from(row.querySelectorAll('*')).map((node) => `${node.tagName}.${node.className}`),
    ];
    expect(look(rows()[1])).toEqual(look(rows()[0]));
    expect(look(rows()[2])).toEqual(look(rows()[0]));
    expect(el.querySelector('.animated')).toBeNull();
  });

  it('shows "brak danych" without a route, in the present tense for a fresh result', () => {
    const text = rows()[3].textContent ?? '';
    expect(text).toContain('brak danych');
    expect(text).toContain('Partia nie ma stanowiska w żadnym z pytań');
    expect(rows()[3].querySelector('app-route-line')).toBeNull();
  });

  it('uses the past tense for a saved result', () => {
    fixture.componentRef.setInput('saved', true);
    fixture.detectChanges();
    expect(rows()[3].textContent).toContain('Partia nie miała stanowiska w żadnym z pytań');
  });
});
