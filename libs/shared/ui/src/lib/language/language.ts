import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  signal,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { en } from './en-US';
import { he } from './he-IL';
import { ru } from './ru-RU';
import { uk } from './uk-UA';

const catalogs = { 'en-US': en, 'ru-RU': ru, 'uk-UA': uk, 'he-IL': he };
type Locale = keyof typeof catalogs;
type Preference = Locale | 'system';
const storageKey = 'tw-language';

function isLocale(value: string | null): value is Locale {
  return value !== null && Object.hasOwn(catalogs, value);
}

export function systemLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    switch (tag.split('-')[0]?.toLowerCase() ?? '') {
      case 'en':
        return 'en-US';
      case 'ru':
        return 'ru-RU';
      case 'uk':
        return 'uk-UA';
      case 'he':
      case 'iw':
        return 'he-IL';
    }
  }
  return 'en-US';
}

@Injectable({ providedIn: 'root' })
export class Language {
  readonly #document = inject(DOCUMENT);
  readonly #view = this.#document.defaultView;
  readonly #meta = inject(Meta);
  readonly #translate = inject(TranslateService);
  readonly #preference = signal<Preference>(this.#read());
  readonly #system = signal(this.#detect());

  readonly preference = this.#preference.asReadonly();
  readonly system = this.#system.asReadonly();
  readonly locale = computed(() => {
    const choice = this.preference();
    return choice === 'system' ? this.system() : choice;
  });
  readonly direction = computed(() => (this.locale() === 'he-IL' ? 'rtl' : 'ltr'));

  constructor() {
    // Small, bundled catalogs keep switching synchronous, including on a deep link.
    for (const [locale, messages] of Object.entries(catalogs)) {
      this.#translate.setTranslation(locale, messages);
    }
    this.#translate.setFallbackLang('en-US');
    this.#apply();
    const changed = () => {
      this.#system.set(this.#detect());
      if (this.preference() === 'system') this.#apply();
    };
    this.#view?.addEventListener('languagechange', changed);
    inject(DestroyRef).onDestroy(() => this.#view?.removeEventListener('languagechange', changed));
  }

  select(choice: string): void {
    if (choice !== 'system' && !isLocale(choice)) throw new RangeError(`Unknown locale: ${choice}`);
    this.#preference.set(choice);
    this.#apply();
    try {
      if (choice === 'system') this.#view?.localStorage.removeItem(storageKey);
      else this.#view?.localStorage.setItem(storageKey, choice);
    } catch (error) {
      console.warn('Could not save language preference', error);
    }
  }

  text(key: string, params?: Record<string, string | number>): string {
    const value: unknown = this.#translate.instant(key, params, this.locale());
    if (typeof value !== 'string') throw new Error(`Expected a text translation for ${key}`);
    return value;
  }

  #apply(): void {
    const locale = this.locale();
    this.#translate.use(locale);
    this.#document.documentElement.lang = locale;
    this.#document.documentElement.dir = this.direction();
    this.#meta.updateTag({ name: 'description', content: this.text('shell.description') });
  }

  #detect(): Locale {
    const navigator = this.#view?.navigator;
    return systemLocale(
      navigator?.languages.length ? navigator.languages : [navigator?.language ?? ''],
    );
  }

  #read(): Preference {
    try {
      const saved = this.#view?.localStorage.getItem(storageKey) ?? null;
      return isLocale(saved) ? saved : 'system';
    } catch (error) {
      console.warn('Could not read language preference', error);
      return 'system';
    }
  }
}

@Injectable()
class LocalizedTitleStrategy extends TitleStrategy {
  readonly #key = signal<string | undefined>(undefined);

  constructor() {
    super();
    const language = inject(Language);
    const title = inject(Title);
    effect(() => {
      const key = this.#key();
      title.setTitle(key ? `${language.text(key)} · TradeWeb` : 'TradeWeb');
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.#key.set(this.buildTitle(snapshot));
  }
}

export function provideLanguage() {
  return makeEnvironmentProviders([
    provideTranslateService(),
    provideEnvironmentInitializer(() => inject(Language)),
    { provide: TitleStrategy, useClass: LocalizedTitleStrategy },
  ]);
}
