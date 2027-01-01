import { TestBed } from '@angular/core/testing';

import indexHtml from '../index.html' with { loader: 'text' };
import { THEME_KEY, ThemeState } from './theme';

// Node 25's built-in localStorage shadows jsdom's and has no methods, so the tests bring their own.
function fakeStorage(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void entries.set(key, value)),
    removeItem: vi.fn((key: string) => void entries.delete(key)),
  };
}

const blocked = () => {
  throw new DOMException('blocked', 'SecurityError');
};
const attribute = () => document.documentElement.getAttribute('data-theme');
const use = (storage: object) => vi.stubGlobal('localStorage', storage);

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeState', () => {
  it('goes system, light, dark, system and keeps no entry for system', () => {
    const storage = fakeStorage();
    use(storage);
    const state = TestBed.inject(ThemeState);
    expect(state.theme()).toBe('system');

    state.change();
    expect([state.theme(), attribute(), storage.entries.get(THEME_KEY)]).toEqual([
      'light',
      'light',
      'light',
    ]);
    state.change();
    expect([state.theme(), attribute(), storage.entries.get(THEME_KEY)]).toEqual([
      'dark',
      'dark',
      'dark',
    ]);
    state.change();
    expect([state.theme(), attribute(), storage.entries.size]).toEqual(['system', null, 0]);
  });

  it('starts from the stored choice and writes nothing until the user changes it', () => {
    const storage = fakeStorage({ [THEME_KEY]: 'dark' });
    use(storage);
    expect(TestBed.inject(ThemeState).theme()).toBe('dark');
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it('treats an unknown value as system', () => {
    use(fakeStorage({ [THEME_KEY]: 'purple' }));
    expect(TestBed.inject(ThemeState).theme()).toBe('system');
  });

  it('still changes the page when storage is blocked', () => {
    use({ getItem: blocked, setItem: blocked, removeItem: blocked });
    const state = TestBed.inject(ThemeState);
    expect(state.theme()).toBe('system');
    state.change();
    expect([state.theme(), attribute()]).toEqual(['light', 'light']);
  });
});

describe('the theme script in index.html', () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)?.[1] ?? '';
  const run = () => new Function(script)();

  it('applies the choice stored by ThemeState, before the app starts', () => {
    for (const theme of ['light', 'dark']) {
      const storage = fakeStorage({ [THEME_KEY]: theme });
      use(storage);
      run();
      expect(attribute()).toBe(theme);
      expect(storage.setItem).not.toHaveBeenCalled();
    }
    expect(script).not.toContain('setItem');
  });

  it('leaves the system theme for no entry, an unknown value and blocked storage', () => {
    for (const storage of [
      fakeStorage(),
      fakeStorage({ [THEME_KEY]: 'purple' }),
      { getItem: blocked },
    ]) {
      use(storage);
      run();
      expect(attribute()).toBeNull();
    }
  });
});
