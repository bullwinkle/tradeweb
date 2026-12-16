# TradeWeb: realtime market dashboard

An Angular 22 application that streams simulated market data from a **Rust → WebAssembly**
generator running in a **Web Worker** and shows live per-instrument metrics: last price, bid–ask
spread, cumulative volume, VWAP and order-book imbalance. A settings page starts new runs with a
different instrument count, batch size and batch interval.

- **Live demo:** <https://bullwinkle.js.org/tradeweb/> (every push to `main` redeploys it)
- **Repository:** <https://github.com/bullwinkle/tradeweb>
- **Task:** [`docs/requirements.md`](docs/requirements.md) (verbatim)
- **Design record:** [`docs/architecture.md`](docs/architecture.md): requirement checklist
  (R1–R47), assumptions, decisions and a traceability table from every requirement to code and
  tests

## Quick start

Prerequisites:

- **Node 24.24.0** and npm 11. `nvm use` reads `.nvmrc`; `engine-strict` rejects other versions.
- **Rust via [rustup](https://rustup.rs)**. `libs/market/producer-wasm/rust-toolchain.toml` pins
  Rust 1.97.1 with the `wasm32-unknown-unknown` target, `rustfmt` and `clippy`, and rustup installs
  them on first use. No wasm-pack, wasm-bindgen or wasm-opt is needed.

```sh
nvm use
npm ci
npx playwright install   # browsers for e2e (once)
npm start                # builds the Wasm, then serves http://localhost:4200
```

## Commands

Everything runs through Nx, which caches task results, including the Rust targets.

| Command                                               | What it does                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------- |
| `npm start`                                           | Dev server on http://localhost:4200                                        |
| `npm test`                                            | Unit tests: Vitest with coverage gates, and `cargo test`                   |
| `npm run lint`                                        | ESLint (type-aware, 0 warnings), `cargo fmt --check`, `clippy -D warnings` |
| `npm run typecheck`                                   | `ngc`/`tsc`, including templates, specs and the worker                     |
| `npm run build`                                       | Production build with budgets (`.wasm` included)                           |
| `npm run e2e` / `npm run e2e:all`                     | Playwright on Chromium / on Chromium, Firefox and WebKit                   |
| **`npm run verify`**                                  | **Definition of Done: format, lint, typecheck, test, build, e2e**          |
| `npx nx run market-producer-wasm:build`               | Compile the generator to `dist/libs/market/producer-wasm/*.wasm`           |
| `npx nx test market-producer`                         | Includes the contract test that runs the compiled `.wasm`                  |
| `npx nx test <project> -c no-coverage -- -t "<name>"` | One focused test                                                           |

## Architecture

An Nx monorepo with a thin app shell. All logic lives in libraries whose dependencies are enforced
by `type:*` / `scope:*` tags (`eslint.config.mjs`).

```mermaid
flowchart LR
  subgraph main["Main thread (Angular, zoneless)"]
    app["apps/web<br/>shell, routes"]
    dash["market-feature-dashboard"]
    set["market-feature-settings"]
    ui["market-ui<br/>table, charts, panel, alert, formatting"]
    store["market-data-access<br/>MarketProducer signal store"]
  end
  subgraph worker["Web Worker"]
    engine["market-producer<br/>engine, scheduler, Wasm adapter"]
    wasm["market-producer-wasm<br/>Rust: PRNG + price model"]
  end
  domain["market-domain<br/>settings rules, update layout,<br/>accumulator, protocol"]
  app --> dash & set
  dash & set --> ui & store
  store -- "start / pause / resume (runId)" --> engine
  engine -- "cumulative snapshot per batch (runId)" --> store
  engine -- "generate(n) → Int32Array view" --> wasm
  store & engine & ui --> domain
```

| Project                                             | Tags                                 | Responsibility                                                                                |
| --------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `libs/market/producer-wasm`                         | `type:wasm`                          | Rust crate: SplitMix64 PRNG, per-instrument random walk, batches written to linear memory     |
| `libs/market/domain`                                | `type:domain` (framework-free)       | Symbols, record layout, settings rules and validation, metric accumulator, worker protocol    |
| `libs/market/producer`                              | `type:data-access`, `runtime:worker` | Worker engine: Wasm loader/adapter, drift-compensating scheduler, run lifecycle, aggregation  |
| `libs/market/data-access`                           | `type:data-access`                   | Root `MarketProducer` store: one worker, commands, runId guard, rAF conflation, status/errors |
| `libs/market/feature-dashboard`, `feature-settings` | `type:feature`                       | Routed pages (`/dashboard`, `/settings`)                                                      |
| `libs/market/ui`                                    | `type:ui`                            | Presentational table, live charts, producer panel, error alert, number formatting             |
| `libs/shared/ui`                                    | `type:ui`                            | Language and theme preferences, switchers, translation catalogs and localized page titles     |
| `libs/shared/design-system`                         | `type:design-system`                 | `--tw-*` CSS tokens with light and dark themes                                                |

All market projects also carry `scope:market`; shared projects carry `scope:shared`.

## Design decisions and trade-offs

- **Tiny C ABI instead of wasm-bindgen.** The crate exports four functions (`abi_version`, `init`,
  `generate`, `buffer_ptr`). JS reads the records through an `Int32Array` view of Wasm memory:
  no glue code, no copies, a 20 KB module. The cost is a hand-written ABI, so the layout is
  versioned (`abi_version`) and checked by a contract test on the compiled module.
- **No `rand`.** SplitMix64 is a few lines and is seeded from `crypto.getRandomValues` (fixed seeds
  in tests), so generation is deterministic and testable, and `getrandom` needs no Wasm setup.
- **Metrics in the worker, cumulative snapshots to the UI.** The worker folds every record into
  O(instruments) state straight from Wasm memory and posts one snapshot per batch. Because
  snapshots are cumulative, the store keeps only the latest one per animation frame and no trade is
  ever lost from volume or VWAP. No event history is kept.
- **Exact money.** Prices are integer cents. Σ(price × qty) stays in a float64 integer while it is
  provably exact and is folded into a `bigint` before it could lose precision; volume has about
  28 years of headroom at the maximum rate. Rounding happens only in the formatter.
- **`runId` on every command and event.** The store drops events from other runs and the engine
  ignores stale commands, so a late snapshot can never overwrite a new run.
- **One producer for the app's lifetime**, created by an app initializer (so a deep link to
  `/settings` starts it too). Apply starts a new run in the same worker; a failure terminates the
  worker and Retry starts exactly one replacement. The worker factory is a DI token, so tests count
  workers.
- **Pause stops the scheduler; resume re-baselines it**, so the paused interval generates nothing.
  An overrunning batch skips missed slots instead of queueing them.
- **Signal Forms** for settings, bound to a local draft. The validation rules live in the domain and
  are reused by the worker as defense in depth. Apply is the only path to the producer.
- **No virtualization.** At most 50 rows, so a semantic `<table>` with fixed column widths and
  `tabular-nums` is cheaper and more accessible than a virtual list.
- **Responsive dashboard.** Wide, tall screens use a viewport-fitted workspace: table at the inline
  start, two stacked charts opposite, with scrolling inside the table. On smaller/shorter screens the
  charts sit side-by-side above the table and the document scrolls; narrow phones stack everything.
  The compact table panel is capped at `clamp(18rem, 60dvh, 32rem)`, with its rows scrolling inside.
  Both charts, all five stats, legends and labels remain available at every size.
- **Local symbol filter.** A labelled search input matches symbols case-insensitively, with a result
  count and empty state. Filtering affects only the table, never the producer or charts; clearing
  it restores every row with its latest cumulative metrics. The input stays above the scrolling rows; a labelled clear (×) button appears while it has text.
- **Chart.js, not a bespoke chart engine.** This MIT-licensed dependency supplies canvas rendering,
  axes, tooltips and responsive resizing; only the required controllers are registered, without
  an Angular wrapper. The selected instrument's last price and cumulative VWAP are sampled at most
  five times a second into a 120-point buffer. The second chart shows current book imbalance.
  These are explicitly sampled views, not a trade history; exact cumulative metrics remain in the
  table. Charts have no animations, are destroyed on navigation, and reset on run/instrument changes.
- **Live language switching.** The header follows browser language preferences (English, Russian,
  Ukrainian or Hebrew; US English fallback). Choose a language to save it locally or System to follow the browser
  again. `@ngx-translate/core` switches text in place without a reload or a separate build per locale.
  Hebrew mirrors the layout; localized prices stay in USD. Switching preserves the run, chart
  history, instrument filter and unsaved settings.
- **Page transitions.** Angular Router animates the main content between Dashboard and Settings.
  The header stays in place. Initial loads, reduced motion and unsupported browsers skip animation.
- **Light, dark or system theme.** A header radio group follows the OS by default. Choosing light
  or dark saves it in `localStorage`; choosing system removes the saved value. The choice is applied
  through `<meta name="color-scheme">`, which the global styles map to the root `color-scheme`, so
  every `light-dark()` token follows it. An inline script in `index.html` applies a saved choice
  before first paint (no flash), and other tabs follow through the `storage` event.
- **One palette for CSS and canvas.** The header and chart panels follow the light/dark `light-dark()`
  tokens like the rest of the UI. Canvas can't evaluate CSS, so the charts let CSS resolve each
  `--tw-chart-*` token to a concrete colour and rebuild themselves (keeping their sampled history)
  when the rendered scheme changes, whether the OS or the switcher changed it.
- **The `.wasm` is a plain asset**, fetched relative to the worker script, so it works under any
  base href. It is fetched with `cache: 'no-cache'` because its name is not content-hashed.
- **GitHub Pages via Actions.** Pages has no SPA rewrites, so the build adds `dashboard.html`,
  `settings.html` and a `404.html` fallback. Unit tests and the production build gate deployment;
  lint and three-browser e2e run in CI in parallel and don't, to keep push-to-live under 2 minutes.

## Testing

| Layer           | Tooling                               | Covers                                                                                                                                                                                                                        |
| --------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust generator  | `cargo test`                          | exact batch sizes, invariants over many seeded batches, bounded steps, state continuity, determinism, reset                                                                                                                   |
| Wasm contract   | Vitest + compiled `.wasm`             | the same properties through the real ABI, plus ABI and trap handling                                                                                                                                                          |
| Domain          | Vitest                                | worked example, zero denominators, isolation, repeats in a batch, 2⁵³ precision, settings boundaries                                                                                                                          |
| Worker engine   | Vitest, fake clock and generator      | scheduling without drift, overrun skipping, pause/resume, stale commands, invalid settings                                                                                                                                    |
| Store and pages | Vitest, zoneless TestBed, fake worker | rAF conflation, runId guard, Apply reset, errors and Retry, cleanup, one producer across navigation                                                                                                                           |
| Charts          | Vitest, fake timers, injected charts  | throttled trailing draws, bounded history, selection, run reset, colour-scheme repaint, timer, listener and chart cleanup                                                                                                     |
| Theme           | Vitest, fake storage and media query  | default system, saved/invalid/blocked storage, System removes the saved value, OS changes, other tabs, switcher radios and labels                                                                                             |
| End to end      | Playwright, 3 browsers, axe           | real worker + Wasm: streaming, pause/navigation, Apply, validation, Retry, charts, table filtering, bounded responsive layouts and scrolling; both themes, chart colours after a live theme switch, saved theme across reload |

Unit tests never wait in real time: the clock, scheduler, seed and worker factory are injected and
timers are faked. Coverage gates: 85 % statements, 80 % branches, 85 % functions and lines per
project. Test titles carry the requirement ids they prove (for example `(R26)`).

By default `npm run e2e:all` starts its own production server, as CI does; it never reuses a development
server. Stop any server on port 4200 before running it. `npm run e2e` remains the fast,
Chromium-only development check.

### Mutation testing and portable behaviour checks

**Actions → Mutation testing → Run workflow** runs Stryker against a selected Nx project's
Vitest suite. On PRs it mutates only added or modified lines in production TypeScript, not tests,
fixtures, templates, styles or Rust. Projects without Vitest are out of scope. Locally:

```sh
npm run mutate -- market-domain
npm run mutate -- --base "$(git merge-base origin/main HEAD)"
```

The runner first invokes the project's Nx test target, so declared task dependencies and cached
outputs are prepared (including the Wasm build required by `market-producer:test`). Stryker then
runs the unmutated suite and uses per-test coverage to select tests for each mutation. A failed
baseline or runner failure fails the job. Scores are advisory: inspect
`Survived` (tests still passed) and `NoCoverage` in the `mutation-reports` artifact
(`dist/mutation` locally). A mutant can be equivalent to the original. Add a public-behaviour
assertion only when the difference matters to a requirement.

Mutation scores cannot establish whether the requirements themselves are right. The existing
Playwright journeys tagged `@contract` check pause/resume across navigation, applying settings
and rejecting invalid input through accessible controls and visible results. They run in normal
CI. To check a rewrite, serve it at the origin below with the same routes, labels and defaults.
`BASE_URL` disables Playwright's server. Skip Nx's inferred server task and cache because the
external build can change independently of this checkout.

```sh
BASE_URL=http://localhost:4300 npx nx e2e web-e2e --excludeTaskDependencies --skip-nx-cache -- -g @contract
```

For a new contract, link the requirement ID in the title and confirm the journey fails when
that rule is deliberately broken. Keep framework setup and internal call counts out of it.

## Performance

Measured on the production build in Chrome at maximum settings (50 instruments, 1,000 updates
every 50 ms = **20,000 updates/s**), after filling the charts' 120-sample buffers:

- An 8-second scrolling trace processed 160,000 updates. Across 3,285 main-thread tasks the longest
  was **3.8 ms**; no long tasks exceeded 50 ms.
- Scrolling frames: 16.7 ms at the 95th percentile, 16.8 ms maximum. Typing in Settings while the
  producer remained at maximum load had at most 2.1 ms input delay.
- Earlier worker profiling measured ~0.23 ms per 1,000-update batch (about 0.5 % busy).
- Chart.js is lazy-loaded with the dashboard, not added to the initial app bootstrap.

These are local steady-state observations, not hardware-independent guarantees. To reproduce:
apply the maximum settings, let the charts fill for 25 seconds, record a DevTools Performance trace
while scrolling the table, then navigate to Settings and type without applying the draft.

## Limitations and next steps

- Settings are not persisted across reloads (not required).
- Field errors are announced on a failed Apply (focus moves to the field). A throttled polite live
  region could also announce errors on blur.
- The price model is a bounded random walk, not an exchange model; there is no order matching.
- A low-severity Dependabot alert for `minimatch` is dev-only and pinned by Nx; it will go away
  with an Nx update.
- Chart history is local to the dashboard view and restarts on navigation; the run's metrics do not.
- Next: a WebSocket transport behind the same protocol. OffscreenCanvas is unnecessary for two
  bounded, non-animated charts unless profiling demonstrates a bottleneck.

## AI-assisted development

Agent instructions are versioned with the code. [`AGENTS.md`](AGENTS.md) is the canonical guide;
`.github/instructions/*.instructions.md` holds path-scoped rules (Angular, Rust, unit tests, e2e,
styles), and `.agents/skills` / `.github/skills` the Nx and modern-web-guidance skills.
