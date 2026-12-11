import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { DEFAULT_SETTINGS, type SettingName, type SettingsDraft } from '@tradeweb/market-domain';
import { settingIssueMessage, settingsSchema, toDraft } from './settings-form';

function settingsFormFor(patch: Partial<Record<SettingName, number | null>>) {
  const draft = signal<SettingsDraft>({ ...toDraft(DEFAULT_SETTINGS), ...patch });
  return form(draft, settingsSchema, { injector: TestBed.inject(Injector) });
}

describe('settingsSchema', () => {
  it('accepts the defaults (R17)', () => {
    expect(settingsFormFor({})().valid()).toBe(true);
  });

  it.each<[SettingName, number, string | null]>([
    ['instrumentCount', 0, 'Enter 1 or more.'],
    ['instrumentCount', 1, null],
    ['instrumentCount', 50, null],
    ['instrumentCount', 51, 'Enter 50 or less.'],
    ['updatesPerBatch', 0, 'Enter 1 or more.'],
    ['updatesPerBatch', 1, null],
    ['updatesPerBatch', 1000, null],
    ['updatesPerBatch', 1001, 'Enter 1,000 or less.'],
    ['batchIntervalMs', 49, 'Enter 50 or more.'],
    ['batchIntervalMs', 50, null],
    ['batchIntervalMs', 2000, null],
    ['batchIntervalMs', 2001, 'Enter 2,000 or less.'],
  ])('%s = %d gives %s (R17)', (name, value, message) => {
    const field = settingsFormFor({ [name]: value })[name]();

    expect(field.errors().map((error) => error.message)).toEqual(message === null ? [] : [message]);
  });

  it.each<[string, number | null, string]>([
    ['a decimal', 1.5, 'integer'],
    ['NaN', Number.NaN, 'integer'],
    ['an empty input', null, 'required'],
  ])('rejects %s (R17, R18)', (_label, value, kind) => {
    const field = settingsFormFor({ instrumentCount: value }).instrumentCount();

    expect(field.errors().map((error) => error.kind)).toEqual([kind]);
  });

  it('exposes the limits to the native input (R17)', () => {
    const field = settingsFormFor({}).updatesPerBatch();

    expect([field.required(), field.min?.(), field.max?.()]).toEqual([true, 1, 1000]);
  });
});

describe('settingIssueMessage', () => {
  it.each<[SettingName, Parameters<typeof settingIssueMessage>[1], string]>([
    ['updatesPerBatch', { kind: 'required' }, 'Enter a whole number from 1 to 1,000.'],
    ['batchIntervalMs', { kind: 'integer' }, 'Enter a whole number, without decimals.'],
    ['batchIntervalMs', { kind: 'min', min: 50 }, 'Enter 50 or more.'],
    ['updatesPerBatch', { kind: 'max', max: 1000 }, 'Enter 1,000 or less.'],
  ])('%s %o → %s', (name, issue, message) => {
    expect(settingIssueMessage(name, issue)).toBe(message);
  });
});
