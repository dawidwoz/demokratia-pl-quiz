import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PartyResult } from '../../quiz.models';
import { ImageOutcome, ResultImage } from './result-image';
import { ResultImageSaver } from './result-image-saver';

const parties: PartyResult[] = [{ id: 1, name: 'Alfa', percent: 75, counted: 8 }];

describe('ResultImage', () => {
  let fixture: ComponentFixture<ResultImage>;
  let el: HTMLElement;
  const png = new Blob(['png']);
  let outcomes: ImageOutcome[];
  /** Settles the image being made. */
  let finish: { resolve: (image: Blob) => void; reject: () => void };
  const saver = {
    create: vi.fn(
      () =>
        new Promise<Blob>((resolve, reject) => {
          finish = { resolve, reject: () => reject(new Error('no canvas')) };
        }),
    ),
    download: vi.fn(),
  };

  const button = () => el.querySelector<HTMLButtonElement>('[data-action="export-image"]')!;
  const press = () => {
    button().click();
    fixture.detectChanges();
  };
  const settle = async (how: () => void) => {
    how();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: ResultImageSaver, useValue: saver }] });
    fixture = TestBed.createComponent(ResultImage);
    el = fixture.nativeElement;
    outcomes = [];
    fixture.componentInstance.outcome.subscribe((outcome) => outcomes.push(outcome));
    fixture.componentRef.setInput('quizTitle', 'Quiz');
    fixture.componentRef.setInput('parties', parties);
    fixture.componentRef.setInput('answered', 8);
    fixture.componentRef.setInput('total', 10);
    fixture.componentRef.setInput('date', '2027-01-02T12:00:00');
    fixture.detectChanges();
  });

  it('says next to the button what the file may reveal and that it outlives the account', () => {
    const hint = document.getElementById(button().getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toContain('nie trafia na serwer');
    expect(hint?.textContent).toContain('poglądy polityczne');
    expect(hint?.textContent).toContain('nie usunie pobranego pliku');
  });

  it('downloads the image of the result shown, once per press', async () => {
    press();
    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain('Tworzenie obrazu');
    press();
    expect(saver.create).toHaveBeenCalledTimes(1);
    expect(saver.create).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Quiz', answers: 'Twoje odpowiedzi: 8 z 10 pytań' }),
    );
    await settle(() => finish.resolve(png));
    expect(saver.download).toHaveBeenCalledExactlyOnceWith(png);
    expect(outcomes).toEqual([null, 'done']);
    expect(button().disabled).toBe(false);
  });

  it('says when the image could not be made and lets the user try again', async () => {
    press();
    await settle(() => finish.reject());
    expect(outcomes).toEqual([null, 'failed']);
    expect(saver.download).not.toHaveBeenCalled();
    press();
    expect(outcomes).toEqual([null, 'failed', null]);
    await settle(() => finish.resolve(png));
    expect(saver.download).toHaveBeenCalledTimes(1);
  });

  it('does not download an image of a result that is no longer shown', async () => {
    press();
    fixture.componentRef.setInput('parties', [{ ...parties[0], percent: 10 }]);
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    await settle(() => finish.resolve(png));
    expect(saver.download).not.toHaveBeenCalled();
    expect(outcomes).toEqual([null]);
  });

  it('does not download anything after it was destroyed', async () => {
    press();
    fixture.destroy();
    finish.resolve(png);
    await new Promise((resolve) => setTimeout(resolve));
    expect(saver.download).not.toHaveBeenCalled();
  });
});
