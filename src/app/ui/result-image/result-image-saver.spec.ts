import { TestBed } from '@angular/core/testing';

import { watchStorageWrites } from '../../../testing/storage-watch';
import { LOGO_MARK } from '../logo/logo-mark';
import { ResultImageContent, resultImageContent } from './result-image-content';
import { IMAGE_FILE_NAME, ResultImageSaver } from './result-image-saver';

const content: ResultImageContent = resultImageContent({
  quizTitle: 'Quiz',
  parties: [
    { id: 1, name: 'Alfa', percent: 75, counted: 8 },
    { id: 2, name: 'Beta', percent: null, counted: 0 },
  ],
  answered: 8,
  total: 8,
  date: '2027-01-02T12:00:00',
  saved: false,
  isSample: false,
});

/** jsdom has no Path2D. */
class FakePath {
  constructor(readonly d: string) {}
}

/**
 * Records the texts drawn, the paths stroked and every colour used, and how deep the saved states are;
 * jsdom has no canvas of its own.
 */
function fakeContext() {
  const drawn: string[] = [];
  const paths: { d: string; depth: number }[] = [];
  const moved: number[] = [];
  let depth = 0;
  const colours = new Set<string>();
  const context = {
    font: '',
    textAlign: 'left',
    lineWidth: 1,
    set fillStyle(value: string) {
      colours.add(value);
    },
    set strokeStyle(value: string) {
      colours.add(value);
    },
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillText: (text: string) => {
      expect(depth).toBe(0); // a logo that leaves its scale behind would move everything after it
      drawn.push(text);
    },
    save: () => depth++,
    restore: () => depth--,
    translate: () => moved.push(depth),
    scale: () => moved.push(depth),
    beginPath: () => undefined,
    roundRect: () => undefined,
    arc: () => undefined,
    fill: () => undefined,
    stroke: (path?: FakePath) => {
      if (path) paths.push({ d: path.d, depth });
    },
  };
  return { context, drawn, colours, paths, moved, depth: () => depth };
}

describe('ResultImageSaver', () => {
  let saver: ResultImageSaver;
  const png = new Blob(['png'], { type: 'image/png' });

  const useCanvas = (context: unknown, blob: Blob | null) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(blob));
  };

  beforeEach(() => {
    saver = TestBed.inject(ResultImageSaver);
    vi.stubGlobal('Path2D', FakePath);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('draws every text and returns the PNG', async () => {
    const { context, drawn } = fakeContext();
    useCanvas(context, png);
    expect(await saver.create(content)).toBe(png);
    for (const text of ['Quiz', 'Alfa', '75%', 'Beta', 'brak danych', 'quiz.demokratia.pl']) {
      expect(drawn).toContain(text);
    }
  });

  it('draws the shared logo once and puts the canvas back as it was', async () => {
    const { context, paths, moved, depth } = fakeContext();
    useCanvas(context, png);
    await saver.create(content);
    expect(paths).toEqual([{ d: LOGO_MARK.route.d, depth: 1 }]);
    expect(moved).toEqual([1, 1]); // moved and scaled only inside the saved state
    expect(depth()).toBe(0);
  });

  it('paints with computed colours, never with a raw token, and leaves no probe behind', async () => {
    const { context, colours } = fakeContext();
    useCanvas(context, png);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      element === document.body
        ? real(element)
        : ({ color: `computed ${(element as HTMLElement).style.color}` } as CSSStyleDeclaration),
    );
    const before = document.body.childElementCount;
    await saver.create(content);
    expect([...colours].sort()).toEqual(
      ['--accent', '--bg', '--border', '--muted', '--surface', '--text', '--track'].map(
        (token) => `computed var(${token})`,
      ),
    );
    expect(document.body.childElementCount).toBe(before);
  });

  it('reads its own colours in a high-contrast mode too', async () => {
    useCanvas(fakeContext().context, png);
    const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    await saver.create(content);
    expect(setProperty.mock.calls[0]).toEqual(['forced-color-adjust', 'none']);
  });

  it('rejects when the browser has no 2D canvas', async () => {
    useCanvas(null, png);
    await expect(saver.create(content)).rejects.toThrow('canvas is not available');
  });

  it('rejects when the image cannot be encoded', async () => {
    useCanvas(fakeContext().context, null);
    await expect(saver.create(content)).rejects.toThrow('could not be encoded');
  });

  it('downloads under a fixed name, removes its link and frees the URL only later', () => {
    vi.useFakeTimers();
    const storage = watchStorageWrites();
    // jsdom has neither of the two.
    const create = vi.fn(() => 'blob:test');
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = revoke;
      },
    );
    let clicked: { name: string; href: string; attached: boolean } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked = { name: this.download, href: this.href, attached: this.isConnected };
    });

    saver.download(png);

    expect(create).toHaveBeenCalledWith(png);
    expect(clicked).toEqual({ name: IMAGE_FILE_NAME, href: 'blob:test', attached: true });
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:test');
    expect(storage.writes()).toBe(0);
    storage.restore();
  });
});
