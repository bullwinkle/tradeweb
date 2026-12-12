import { TestBed } from '@angular/core/testing';
import { Language, provideLanguage, systemLocale } from './language';

describe('Language', () => {
  function start() {
    TestBed.configureTestingModule({ providers: [provideLanguage()] });
    return TestBed.inject(Language);
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.removeItem('tw-language');
    document.documentElement.lang = 'en-US';
    document.documentElement.dir = 'ltr';
  });

  it.each([
    [['fr', 'ru-UA', 'en'], 'ru-RU'],
    [['uk-UA', 'ru'], 'uk-UA'],
    [['pl', 'uk', 'en'], 'uk-UA'],
    [['HE-il', 'ru'], 'he-IL'],
    [['iw'], 'he-IL'],
    [['en-GB', 'ru'], 'en-US'],
    [['de-DE'], 'en-US'],
    [[], 'en-US'],
  ] as const)('matches browser preferences %j in order', (tags, expected) => {
    expect(systemLocale(tags)).toBe(expected);
  });

  it('follows the browser until a language is pinned and can return to system mode', () => {
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ru']);
    localStorage.setItem('tw-language', 'unsupported');
    const language = start();
    expect(language.locale()).toBe('ru-RU');
    languages.mockReturnValue(['he']);
    window.dispatchEvent(new Event('languagechange'));
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'סביבת המסחר של TradeWeb בזמן אמת',
    );
    language.select('en-US');
    languages.mockReturnValue(['ru']);
    window.dispatchEvent(new Event('languagechange'));
    expect(document.documentElement.lang).toBe('en-US');
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem('tw-language')).toBe('en-US');
    language.select('system');
    expect(document.documentElement.lang).toBe('ru-RU');
    expect(localStorage.getItem('tw-language')).toBeNull();
  });

  it('applies a saved preference before rendering and rejects an unknown locale', () => {
    localStorage.setItem('tw-language', 'he-IL');
    const language = start();
    expect(language.text('shell.language')).toBe('שפה');
    expect(() => language.select('unknown')).toThrow(RangeError);
    expect(language.locale()).toBe('he-IL');
  });

  it('still switches when storage is unavailable', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const language = start();
    language.select('ru-RU');
    expect(language.text('shell.language')).toBe('Язык');
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
