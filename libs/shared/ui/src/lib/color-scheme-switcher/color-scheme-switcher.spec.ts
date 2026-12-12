import { TestBed } from '@angular/core/testing';
import {
  COLOR_SCHEME_STORAGE,
  COLOR_SCHEME_STORAGE_KEY,
  ColorScheme,
  SYSTEM_DARK_QUERY,
} from '../color-scheme/color-scheme';
import { ColorSchemeSwitcher } from './color-scheme-switcher';
import { provideLanguage } from '../language/language';

describe('ColorSchemeSwitcher', () => {
  let systemDark: EventTarget & { matches: boolean };
  let storage: Storage;

  async function render() {
    TestBed.configureTestingModule({
      imports: [ColorSchemeSwitcher],
      providers: [
        provideLanguage(),
        { provide: COLOR_SCHEME_STORAGE, useValue: storage },
        { provide: SYSTEM_DARK_QUERY, useValue: systemDark },
      ],
    });
    const fixture = TestBed.createComponent(ColorSchemeSwitcher);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const radio = (name: RegExp) => {
      const input = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
        (candidate) => name.test(candidate.labels?.[0]?.textContent.trim() ?? ''),
      );
      if (input === undefined) throw new Error(`No radio named ${name}`);
      return input;
    };
    return { fixture, host, radio, scheme: TestBed.inject(ColorScheme) };
  }

  beforeEach(() => {
    systemDark = Object.assign(new EventTarget(), { matches: true });
    storage = window.localStorage;
    storage.clear();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    storage.clear();
    for (const element of document.head.querySelectorAll('meta[name="color-scheme"]')) {
      element.remove();
    }
  });

  it('offers light, dark and system as one named radio group, with system selected by default', async () => {
    const { host, radio } = await render();

    expect(host.querySelector('fieldset legend')?.textContent).toBe('Theme');
    const radios = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((input) => input.labels?.[0]?.textContent.trim())).toEqual([
      'Light',
      'Dark',
      'System (currently dark)',
    ]);
    expect(new Set(radios.map((input) => input.name)).size).toBe(1);
    expect(radio(/^System/).checked).toBe(true);
  });

  it('applies and saves the chosen scheme', async () => {
    const { fixture, radio, scheme } = await render();

    radio(/^Light$/).click();
    await fixture.whenStable();

    expect(scheme.rendered()).toBe('light');
    expect(storage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('light');
    expect(radio(/^Light$/).checked).toBe(true);

    radio(/^System/).click();
    await fixture.whenStable();

    expect(scheme.rendered()).toBe('dark');
    expect(storage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
  });

  it('checks a saved choice and keeps the system label current', async () => {
    storage.setItem(COLOR_SCHEME_STORAGE_KEY, 'dark');
    const { fixture, radio } = await render();

    expect(radio(/^Dark$/).checked).toBe(true);

    systemDark.matches = false;
    systemDark.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(radio(/^System/).labels?.[0]?.textContent.trim()).toBe('System (currently light)');
    expect(radio(/^System/).labels?.[0]?.title).toBe('System (currently light)');
    expect(radio(/^Dark$/).checked).toBe(true);
  });

  it('gives each switcher its own radio group', async () => {
    const { host } = await render();
    const second = TestBed.createComponent(ColorSchemeSwitcher);
    await second.whenStable();

    const name = (element: HTMLElement) => element.querySelector('input')?.name;
    expect(name(second.nativeElement as HTMLElement)).not.toBe(name(host));
  });
});
