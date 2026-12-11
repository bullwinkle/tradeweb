---
applyTo: '**/*.spec.ts,**/*.test.ts'
description: 'Unit testing with Vitest + Analog (zoneless Angular TestBed)'
---

# Unit tests (Vitest 5 + Analog, jsdom, zoneless)

- Runner: Vitest with globals (`describe`, `it`, `expect`, `vi`). Angular projects use the Analog plugin
  and a zoneless TestBed (`src/test-setup.ts`; don't modify it per test).
- Run: `npx nx test <project>` (full, with coverage gate) or
  `npx nx test <project> -c no-coverage -- <file-filter> -t "<test name>"` while iterating.
- `describe` titles are **string literals** (`describe('PriceCell', …)`). `vitest/valid-title` rejects
  identifiers.
- One behaviour per `it`; name it as a sentence describing the behaviour. Use `it.each` tables for
  edge cases (empty, boundary, NaN/Infinity, out-of-order, duplicates, large volumes).
- Test **behaviour through public APIs**, not private methods or implementation details.

## Pure TS (domain, util, design-system)

- Plain functions in, values out; no TestBed. Algorithms get exhaustive edge-case tables and at least
  one large-input test asserting complexity-sensitive behaviour (e.g. 100k items stays correct).

## Angular

- Components: `TestBed.configureTestingModule({ imports: [Cmp], providers: [...] })`, then
  `TestBed.createComponent(Cmp)`. Set inputs with `fixture.componentRef.setInput('name', value)` and
  call `await fixture.whenStable()` before asserting the DOM.
- Query the DOM by role/text/label semantics where possible. Assert what the user sees.
- Services/stores: `TestBed.inject(X)`. Use `TestBed.tick()` to flush effects and sync signals.
- Prefer **DI fakes** (`{ provide: QuoteStream, useValue: fakeStream }`) over `vi.mock` of modules.
- HTTP: `provideHttpClient()` + `provideHttpClientTesting()` with `HttpTestingController`; verify no
  outstanding requests.
- Routing: `provideRouter([...])` + `RouterTestingHarness` for routed components.

## Time, frames, streams

- `vi.useFakeTimers()` fakes `setTimeout`, `setInterval`, `Date` **and `requestAnimationFrame`**.
  Advance with `vi.advanceTimersByTime(ms)` / `vi.advanceTimersToNextFrame()`. Always restore with
  `vi.useRealTimers()` in `afterEach`.
- RxJS: use `TestScheduler` marble tests for operators (throttling, buffering, retry, backoff), or
  `Subject`-driven fakes plus fake timers for integration.
- Canvas: jsdom has no 2D context. Test drawing logic as pure functions (geometry, scales, dirty
  regions) and stub `getContext` only to assert the integration call happens.

## Hygiene

- No `.only` / `.skip`, no sleeps, no real network, no order-dependence between tests.
- Coverage thresholds (85/80/85/85) are enforced per project on full runs. Write meaningful tests, not
  coverage padding.
