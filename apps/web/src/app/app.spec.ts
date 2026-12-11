import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

@Component({ template: '<h1>Routed page</h1>' })
class RoutedPage {}

describe('App', () => {
  it('bootstraps with the real application config', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('main')).not.toBeNull();
  });

  it('renders routed content inside the main landmark', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '', component: RoutedPage }])],
    });
    const fixture = TestBed.createComponent(App);

    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();

    const main = (fixture.nativeElement as HTMLElement).querySelector('main');
    expect(main?.querySelector('h1')?.textContent).toBe('Routed page');
  });
});
