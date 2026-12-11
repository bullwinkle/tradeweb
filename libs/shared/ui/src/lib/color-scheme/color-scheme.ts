import {
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';

export type ColorSchemeName = 'light' | 'dark';
export type ColorSchemePreference = ColorSchemeName | 'system';

/** Also read by the inline script in `apps/web/src/index.html`, which applies it before first paint. */
export const COLOR_SCHEME_STORAGE_KEY = 'tw-color-scheme';

export type ColorSchemeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** `localStorage`, or null when the browser blocks site data. */
export const COLOR_SCHEME_STORAGE = new InjectionToken<ColorSchemeStorage | null>(
  'COLOR_SCHEME_STORAGE',
  {
    factory: () => {
      const view = inject(DOCUMENT).defaultView;
      try {
        return view?.localStorage ?? null;
      } catch {
        return null;
      }
    },
  },
);

/** `(prefers-color-scheme: dark)`: a `MediaQueryList` in browsers, null without `matchMedia`. */
export type SystemDarkQuery = EventTarget & { readonly matches: boolean };

export const SYSTEM_DARK_QUERY = new InjectionToken<SystemDarkQuery | null>('SYSTEM_DARK_QUERY', {
  factory: () => {
    const view = inject(DOCUMENT).defaultView;
    return view !== null && 'matchMedia' in view
      ? view.matchMedia('(prefers-color-scheme: dark)')
      : null;
  },
});

/**
 * The page's colour scheme: an environment service (like CDK `Directionality`) that any component
 * may read. `system` follows the OS and saves nothing; `light` and `dark` pin a scheme and are saved
 * in `localStorage`, even if the OS later matches them.
 *
 * The scheme is applied through `<meta name="color-scheme">`, which the global styles map to the
 * root `color-scheme`, so every `light-dark()` token follows it. Other tabs stay in sync through
 * the `storage` event.
 */
@Injectable({ providedIn: 'root' })
export class ColorScheme {
  readonly #document = inject(DOCUMENT);
  readonly #storage = inject(COLOR_SCHEME_STORAGE);
  readonly #query = inject(SYSTEM_DARK_QUERY);
  readonly #meta = colorSchemeMeta(this.#document);

  readonly #preference = signal(parse(this.#read()));
  readonly #system = signal(this.#querySystem());

  /** The user's choice. */
  readonly preference = this.#preference.asReadonly();
  /** The operating system's scheme. */
  readonly system = this.#system.asReadonly();
  /** The scheme the page is rendered in. */
  readonly rendered = computed<ColorSchemeName>(() => {
    const preference = this.#preference();
    return preference === 'system' ? this.#system() : preference;
  });

  constructor() {
    this.#apply(this.#preference());
    const onSystemChange = () => this.#system.set(this.#querySystem());
    const onStorage = (event: StorageEvent) => {
      // A null key means another tab cleared the storage.
      if (event.key === null || event.key === COLOR_SCHEME_STORAGE_KEY) {
        this.#apply(parse(event.newValue));
      }
    };
    const view = this.#document.defaultView;
    this.#query?.addEventListener('change', onSystemChange);
    view?.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => {
      this.#query?.removeEventListener('change', onSystemChange);
      view?.removeEventListener('storage', onStorage);
    });
  }

  /** Applies and saves a preference; `system` removes the saved value. */
  select(preference: ColorSchemePreference): void {
    this.#apply(preference);
    try {
      if (preference === 'system') {
        this.#storage?.removeItem(COLOR_SCHEME_STORAGE_KEY);
      } else {
        this.#storage?.setItem(COLOR_SCHEME_STORAGE_KEY, preference);
      }
    } catch {
      // Blocked or full storage: the choice still applies until the page is reloaded.
    }
  }

  #apply(preference: ColorSchemePreference): void {
    this.#preference.set(preference);
    this.#meta.content = preference === 'system' ? 'light dark' : preference;
  }

  #read(): string | null {
    try {
      return this.#storage?.getItem(COLOR_SCHEME_STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  #querySystem(): ColorSchemeName {
    return this.#query?.matches === true ? 'dark' : 'light';
  }
}

function parse(value: string | null): ColorSchemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function colorSchemeMeta(document: Document): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (existing !== null) return existing;
  const meta = document.createElement('meta');
  meta.name = 'color-scheme';
  document.head.append(meta);
  return meta;
}
