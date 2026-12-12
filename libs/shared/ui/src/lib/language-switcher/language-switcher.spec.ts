import { TestBed } from '@angular/core/testing';
import { provideLanguage } from '../language/language';
import { LanguageSwitcher } from './language-switcher';

describe('LanguageSwitcher', () => {
  afterEach(() => {
    localStorage.removeItem('tw-language');
  });

  it('keeps language names recognizable as the accessible label changes', async () => {
    TestBed.configureTestingModule({ providers: [provideLanguage()] });
    const fixture = TestBed.createComponent(LanguageSwitcher);
    await fixture.whenStable();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select')!;
    expect(select.value).toBe('system');
    expect(select.getAttribute('aria-label')).toBe('Language');
    select.value = 'he-IL';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(select.getAttribute('aria-label')).toBe('שפה');
    expect([...select.options].slice(1).map((option) => option.text)).toEqual([
      'English',
      'Русский',
      'Українська',
      'עברית',
    ]);
    select.value = 'system';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(select.getAttribute('aria-label')).toBe('Language');
  });
});
