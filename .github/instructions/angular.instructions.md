---
applyTo: 'apps/**/*.ts,apps/**/*.html,libs/**/*.ts,libs/**/*.html'
description: 'Angular 22 conventions: zoneless, signals-first, OnPush, standalone'
---

# Angular conventions (Angular 22, zoneless)

## Components

- Standalone (default; never write `standalone: true`). **OnPush is the default** in Angular 22. Never
  opt into `ChangeDetectionStrategy.Eager`.
- Style-guide file names without type suffixes: `price-cell.ts` exports `PriceCell`; template
  `price-cell.html`, styles `price-cell.css`, spec `price-cell.spec.ts`.
- Signal APIs only: `input()` / `input.required()`, `model()`, `output()`, `viewChild()` /
  `contentChildren()`. No decorators for these (`@Input`, `@Output`, `@ViewChild`, `@HostBinding`,
  `@HostListener`).
- Host bindings and listeners go in the `host: {}` metadata.
- Class members used only by the template are `protected`. Injected deps and signals are `readonly`.
- `inject()` instead of constructor parameters.
- Smart vs. presentational: `feature-*` components orchestrate state; `ui` components are pure
  (inputs in, outputs out, no injected stores or HTTP). Exception: environment services such as
  `ColorScheme` (`@tradeweb/shared-ui`), which describe the page rather than app state.

## Templates

- Native control flow: `@if`, `@for (x of xs; track x.id)` (**always** track a stable id, never `$index`
  for mutable lists), `@switch`, `@let`, `@defer`.
- `[class.foo]` / `[style.width.px]` bindings, not `ngClass` / `ngStyle`.
- No function calls in templates except signal reads and pure pipes. Derive values with `computed()`.
- Accessibility is enforced by lint (`@angular-eslint/template/*`): semantic elements, labels,
  keyboard support, no positive `tabindex`.

## State & reactivity

- `signal()` for local state, `computed()` for derived state, `linkedSignal()` for state reset by a source.
- `effect()` only to sync with non-Angular things (canvas, storage, logging). Never to propagate
  state between signals. For DOM/canvas work after render use `afterRenderEffect()` / `afterNextRender()`.
- Async data: `resource()` / `httpResource()` for request–response. **RxJS for streams** (WebSocket,
  ticks, retries, backpressure) in `data-access`, exposed to components as signals via `toSignal()`.
  Use `takeUntilDestroyed()` for manual subscriptions.
- State services (signal stores) live in `data-access`. Expose `asReadonly()` signals plus intent
  methods; never expose writable signals.
- For high-frequency updates, coalesce per animation frame and keep object identity for unchanged
  entities (see the performance playbook in `AGENTS.md`).

## DI, routing, forms

- `providedIn: 'root'` only for truly app-wide singletons. Feature-scoped state is provided in the
  feature's route `providers`.
- Use `InjectionToken`s for configuration (e.g. WebSocket URL) and provide them in `app.config.ts`.
- Feature libs export `export const <FEATURE>_ROUTES: Routes`. The app lazy-loads them with
  `loadChildren`. Route params are bound to inputs (`withComponentInputBinding()`).
- Forms: Signal Forms (`@angular/forms/signals`) or typed reactive forms. Never untyped forms.

## Types & errors

- Model in `domain` libs: `readonly` interfaces, discriminated unions, branded ids where useful.
  No classes with framework dependencies.
- No `any`, no non-null `!`, no enums (use `as const` objects + union types).
- Handle errors at the edge (data-access) and surface them as typed state (`{ status: 'error', error }`).
