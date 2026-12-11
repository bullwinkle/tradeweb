import { TestBed } from '@angular/core/testing';
import {
  COLOR_SCHEME_STORAGE,
  COLOR_SCHEME_STORAGE_KEY,
  ColorScheme,
  type ColorSchemeStorage,
  SYSTEM_DARK_QUERY,
} from './color-scheme';

class FakeStorage implements ColorSchemeStorage {
  readonly #items = new Map<string, string>();

  constructor(saved?: string) {
    if (saved !== undefined) this.#items.set(COLOR_SCHEME_STORAGE_KEY, saved);
  }

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#items.set(key, value);
  }

  removeItem(key: string): void {
    this.#items.delete(key);
  }
}

const blockedStorage: ColorSchemeStorage = {
  getItem: () => {
    throw new DOMException('Blocked', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('Full', 'QuotaExceededError');
  },
  removeItem: () => {
    throw new DOMException('Blocked', 'SecurityError');
  },
};

describe('ColorScheme', () => {
  let systemDark: EventTarget & { matches: boolean };

  function create(storage: ColorSchemeStorage | null = new FakeStorage()) {
    TestBed.configureTestingModule({
      providers: [
        { provide: COLOR_SCHEME_STORAGE, useValue: storage },
        { provide: SYSTEM_DARK_QUERY, useValue: systemDark },
      ],
    });
    return TestBed.inject(ColorScheme);
  }

  const meta = () => document.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

  function setSystemDark(matches: boolean) {
    systemDark.matches = matches;
    systemDark.dispatchEvent(new Event('change'));
  }

  function storageEvent(key: string | null, newValue: string | null) {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  }

  beforeEach(() => {
    systemDark = Object.assign(new EventTarget(), { matches: false });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    for (const element of document.head.querySelectorAll('meta[name="color-scheme"]')) {
      element.remove();
    }
  });

  it('follows the system scheme by default and lets the page use both schemes', () => {
    const scheme = create();

    expect(scheme.preference()).toBe('system');
    expect(scheme.rendered()).toBe('light');
    expect(meta()?.content).toBe('light dark');

    setSystemDark(true);

    expect(scheme.system()).toBe('dark');
    expect(scheme.rendered()).toBe('dark');
  });

  it.each(['light', 'dark'] as const)('restores a saved %s choice', (saved) => {
    const scheme = create(new FakeStorage(saved));

    expect(scheme.preference()).toBe(saved);
    expect(scheme.rendered()).toBe(saved);
    expect(meta()?.content).toBe(saved);
  });

  it.each(['', 'system', 'DARK', 'blue'])('treats a saved %j as the system default', (saved) => {
    expect(create(new FakeStorage(saved)).preference()).toBe('system');
  });

  it('reuses the colour-scheme meta that the inline script already applied', () => {
    const existing = document.createElement('meta');
    existing.name = 'color-scheme';
    existing.content = 'dark';
    document.head.append(existing);

    create(new FakeStorage('dark'));

    expect(document.head.querySelectorAll('meta[name="color-scheme"]')).toHaveLength(1);
    expect(meta()).toBe(existing);
  });

  it.each(['light', 'dark'] as const)('applies and saves an explicit %s choice', (choice) => {
    const storage = new FakeStorage();
    const scheme = create(storage);

    scheme.select(choice);

    expect(scheme.preference()).toBe(choice);
    expect(scheme.rendered()).toBe(choice);
    expect(meta()?.content).toBe(choice);
    expect(storage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe(choice);
  });

  it('removes the saved value and follows the system again when system is chosen', () => {
    const storage = new FakeStorage('light');
    setSystemDark(true);
    const scheme = create(storage);

    scheme.select('system');

    expect(storage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
    expect(scheme.rendered()).toBe('dark');
    expect(meta()?.content).toBe('light dark');
  });

  it('keeps an explicit choice when the system scheme changes, even to the same scheme', () => {
    const storage = new FakeStorage();
    const scheme = create(storage);
    scheme.select('dark');

    setSystemDark(true);
    setSystemDark(false);

    expect(scheme.system()).toBe('light');
    expect(scheme.rendered()).toBe('dark');
    expect(storage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');
  });

  it.each([
    ['blocked', blockedStorage],
    ['unavailable', null],
  ])('still applies choices for this page when storage is %s', (_, storage) => {
    const scheme = create(storage);
    expect(scheme.preference()).toBe('system');

    scheme.select('dark');
    expect(scheme.rendered()).toBe('dark');

    scheme.select('system');
    expect(meta()?.content).toBe('light dark');
  });

  it('follows a choice made in another tab', () => {
    const scheme = create();

    storageEvent(COLOR_SCHEME_STORAGE_KEY, 'dark');
    expect(scheme.preference()).toBe('dark');
    expect(meta()?.content).toBe('dark');

    storageEvent('unrelated', 'light');
    expect(scheme.preference()).toBe('dark');

    storageEvent(COLOR_SCHEME_STORAGE_KEY, null);
    expect(scheme.preference()).toBe('system');
  });

  it('returns to the system scheme when another tab clears the storage', () => {
    const scheme = create(new FakeStorage('light'));

    storageEvent(null, null);

    expect(scheme.preference()).toBe('system');
  });

  it('stops listening when the application is destroyed', () => {
    const scheme = create();

    TestBed.resetTestingModule();
    setSystemDark(true);
    storageEvent(COLOR_SCHEME_STORAGE_KEY, 'light');

    expect(scheme.system()).toBe('light');
    expect(scheme.preference()).toBe('system');
  });

  it('defaults to localStorage and the prefers-color-scheme media query', () => {
    const matchMedia = vi.fn(() => systemDark);
    vi.stubGlobal('matchMedia', matchMedia);
    try {
      expect(TestBed.inject(COLOR_SCHEME_STORAGE)).toBe(window.localStorage);
      expect(TestBed.inject(SYSTEM_DARK_QUERY)).toBe(systemDark);
      expect(matchMedia).toHaveBeenCalledExactlyOnceWith('(prefers-color-scheme: dark)');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
