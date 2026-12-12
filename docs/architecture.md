# Architecture

Design record for the realtime fintech dashboard ([requirements](requirements.md)). It covers the
requirement analysis, the architecture decisions and their trade-offs, and a traceability table from
every requirement to its implementation and tests.

## 1. Requirement checklist

Every "must", metric rule and edge case from the spec, numbered for traceability (§ 16).

**General**

| Id  | Requirement                                                                                   |
| --- | --------------------------------------------------------------------------------------------- |
| R1  | Angular + TypeScript application with two pages: live market dashboard and producer settings. |
| R2  | A candidate-written WebAssembly library generates the simulated data (language: Rust).        |
| R3  | The Wasm producer is loaded and executed inside a Web Worker.                                 |

**Dashboard**

| Id  | Requirement                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R4  | Live table, one row per fictional instrument identified by a symbol (`ALFA`, `BETA`, …).                                                                              |
| R5  | Last traded price = price of the instrument's latest generated trade.                                                                                                 |
| R6  | Bid–ask spread = `askPrice − bidPrice` of the latest update.                                                                                                          |
| R7  | Volume = Σ trade quantity since the run started. Cumulative (no rolling window), each trade counted once, book quantities excluded.                                   |
| R8  | VWAP = Σ(price × quantity) / Σ quantity since the run started (cumulative).                                                                                           |
| R9  | Imbalance = `(bidQty − askQty) / (bidQty + askQty)` from the latest bid/ask quantities.                                                                               |
| R10 | Before any data arrives: unavailable values and zero volume.                                                                                                          |
| R11 | A zero denominator gives an unavailable value (VWAP with zero volume, imbalance with an empty book).                                                                  |
| R12 | Prices formatted as currency; imbalance as a value between −1 and +1.                                                                                                 |
| R13 | Pause/Resume control.                                                                                                                                                 |
| R14 | Basic producer status.                                                                                                                                                |
| R15 | Pause stops generation. Resume keeps current values and totals and generates nothing for the paused interval.                                                         |
| R16 | Worked example: trades 10 @ $100 and 30 @ $102, bid $101.96 / ask $102, bid qty 600 / ask qty 400 → last $102, volume 40, VWAP $101.50, spread $0.04, imbalance 0.20. |

**Settings**

| Id  | Requirement                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| R17 | Validated form: instrument count (default 5, 1–50), updates per batch (default 100, 1–1,000), batch interval ms (default 500, 50–2,000). |
| R18 | All settings are integers.                                                                                                               |
| R19 | Updates per batch is the total across all instruments; an instrument may appear more than once in a batch.                               |
| R20 | Editing the form does not affect the producer. Only **Apply** starts a new run with the new settings.                                    |
| R21 | Apply clears the previous run's values and totals.                                                                                       |
| R22 | Apply starts generation even when the previous run was paused.                                                                           |
| R23 | The application starts with the defaults.                                                                                                |
| R24 | Navigation preserves the active run and its running/paused state.                                                                        |
| R25 | Navigation creates no additional producers.                                                                                              |
| R26 | Results from a previous run never overwrite the new run's state.                                                                         |
| R27 | No persistence across reloads (explicitly not required).                                                                                 |

**Wasm producer and worker**

| Id  | Requirement                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------- |
| R28 | Wasm generates market updates (one trade + current bid/ask snapshot), not dashboard metrics.          |
| R29 | The generator keeps per-instrument state between calls.                                               |
| R30 | Batches have exactly the requested size.                                                              |
| R31 | Prices evolve from previous values (random walk, not independent draws).                              |
| R32 | Invariants: prices > 0, bid < ask, trade quantity > 0, book quantities ≥ 0, trade price ∈ {bid, ask}. |
| R33 | Randomness and price generation genuinely run in Wasm.                                                |
| R34 | Integer cents for generated prices; calculated prices are rounded only for display.                   |
| R35 | The complete event history is never retained.                                                         |
| R36 | The UI may refresh less often than data is produced, but every trade contributes to volume and VWAP.  |
| R37 | The UI stays usable as the generation rate increases.                                                 |
| R38 | Meaningful initialization errors.                                                                     |
| R39 | Producer resources are cleaned up when replaced or no longer needed.                                  |

**Tests and delivery**

| Id  | Requirement                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------- |
| R40 | Unit tests: metrics (worked example, zero denominators, isolation between instruments).                   |
| R41 | Unit tests: settings validation and reset on Apply.                                                       |
| R42 | Unit tests: pause/resume and rejection of previous-run results.                                           |
| R43 | Unit tests: generator batch sizes and valid generated values.                                             |
| R44 | Tests use fixed inputs / controllable dependencies and no long real-time waits.                           |
| R45 | GitHub repository with app, Wasm source, tests and a README (build, run, test); development history kept. |
| R46 | Every push automatically builds and redeploys; no manual steps.                                           |
| R47 | Repository and live demo links are accessible to the interviewers.                                        |

## 2. Ambiguities and assumptions

| #   | Ambiguity                                          | Assumption                                                                                                                                                                                              |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | "Latest" when an instrument repeats within a batch | Generation order is the time order. The last occurrence in the batch wins for last price, spread and book quantities; every occurrence counts for volume/VWAP.                                          |
| A2  | Spread before any data                             | Unavailable (no bid/ask yet), like the other price metrics. Spread is never zero-denominator, and bid < ask makes it ≥ $0.01.                                                                           |
| A3  | "Latest available buying and selling quantities"   | The book snapshot carried by the instrument's latest update (each update carries a full top-of-book snapshot).                                                                                          |
| A4  | Imbalance format                                   | Signed, 2 decimals: `+0.20`, `−0.35`, `0.00`. Exactly representable range [−1, +1].                                                                                                                     |
| A5  | Volume format                                      | Integer with grouping separators (`1,234,567`), always shown (0 before data).                                                                                                                           |
| A6  | Display rounding                                   | `Intl.NumberFormat` USD with 2 fraction digits (half-expand). VWAP is rounded only there.                                                                                                               |
| A7  | Instrument symbols                                 | A fixed list of 50 fictional 4-letter symbols; instrument count N uses the first N (`ALFA, BETA, GAMA, DLTA, EPSI` by default).                                                                         |
| A8  | "Basic producer status"                            | `initializing · running · paused · error`, plus run number, effective settings, total updates and measured updates/s.                                                                                   |
| A9  | Apply with unchanged settings                      | Still starts a new run (explicit user intent: "start over"). Apply on an invalid form starts nothing: it reveals every error and focuses the first invalid field (a disabled button would not say why). |
| A10 | Pause before the producer is ready                 | Pause/Resume is enabled only in `running`/`paused`. Apply and Retry are always possible.                                                                                                                |
| A11 | Timing of the first batch                          | One interval after a run starts or resumes: batches happen at `t₀ + k × interval`. Resume re-baselines `t₀`, so nothing is generated for the paused interval.                                           |
| A12 | Batch overrun / throttled timers                   | Missed slots are skipped, never queued or replayed in a burst. The measured rate shows the shortfall.                                                                                                   |
| A13 | Seed                                               | A fresh random seed per run (`crypto.getRandomValues`); fixed seeds in tests. Same seed ⇒ same data (determinism).                                                                                      |
| A14 | Settings form initial values                       | The active run's settings. The draft is discarded on navigation (no persistence, R27).                                                                                                                  |
| A15 | Producer while on the settings page                | Keeps generating (navigation preserves the running state, R24). The dashboard shows the accumulated values when you come back.                                                                          |
| A16 | Number input edge cases                            | Empty → "required"; `1.5` → "integer"; unparsable → "number"; `1e2` is the integer 100 (valid).                                                                                                         |
| A17 | Error during a run (e.g. worker crash)             | Status `error` with a message and Retry. Retry replaces the worker and starts a new run with the same settings.                                                                                         |
| A18 | Hosting                                            | GitHub Pages under `/tradeweb/` (public repo on GitHub Free, enabled by the owner).                                                                                                                     |

## 3. Load envelope

| Quantity               | Minimum        | Default    | Maximum                                    |
| ---------------------- | -------------- | ---------- | ------------------------------------------ |
| Instruments            | 1              | 5          | 50                                         |
| Updates per batch      | 1              | 100        | 1,000                                      |
| Batches per second     | 0.5 (2,000 ms) | 2 (500 ms) | 20 (50 ms)                                 |
| Nominal updates/s      | 0.5            | 200        | **20,000**                                 |
| Wasm output per batch  | 28 B           | 2.8 KB     | 28 KB (1,000 × 7 × `i32`), reused in place |
| Worker → UI messages/s | 0.5            | 2          | 20 (one cumulative snapshot per batch)     |
| UI renders/s           | ≤ messages/s   | ≤ 2        | ≤ 20, and never more than one per frame    |
| Rows rendered          | 1              | 5          | 50 (no virtualization needed)              |

At the maximum, the worker aggregates 20,000 updates/s straight from Wasm memory (tens of
microseconds per batch). The main thread only receives ≤ 20 small messages/s (≤ 50 rows each) and
renders at most once per animation frame.

## 4. Risks

| Risk                                                                                                                                 | Mitigation                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Angular's builder bundles workers with esbuild **without plugins** (`plugins: undefined`), so `.wasm` imports don't work in a worker | Ship the `.wasm` as a static asset and load it with `instantiateStreaming(fetch(url))` (+ `arrayBuffer` fallback). Proven first in the walking skeleton.       |
| Sub-path hosting (`/tradeweb/`) breaks asset URLs                                                                                    | Resolve the `.wasm` URL relative to the worker script, which the builder emits at the app's base path. Verified on a production build served under a sub-path. |
| Stale `.wasm` cached after a deploy (ABI drift between worker and module)                                                            | `abi_version()` export checked at load (clear error), and `fetch(…, { cache: 'no-cache' })` revalidates.                                                       |
| Float precision of cumulative sums                                                                                                   | Exact accumulation: Σ(price × qty) stays in `float64` while provably exact, then folds into a `bigint` (§ 9).                                                  |
| Main-thread jank at 20k updates/s                                                                                                    | Aggregation in the worker; cumulative snapshots; rAF conflation; no per-update objects or messages.                                                            |
| Late events from a previous run corrupt a new run                                                                                    | Monotonic `runId` on every command and event; guarded in both the store and the engine.                                                                        |
| Extra producers on navigation                                                                                                        | One root-level store owns the only worker; tested with a counting fake factory.                                                                                |
| Rust/Wasm toolchain drift between laptops and CI                                                                                     | The crate's `rust-toolchain.toml` pins channel, target and components. Nx caches the Wasm build by its inputs.                                                 |
| Pages requires a public repository on GitHub Free                                                                                    | The owner made the repository public and enabled Pages; until then the deploy built but skipped publishing.                                                    |
| Screen-reader noise from a fast-changing live region                                                                                 | Only the short state line (state and run number) is in `role="status"`; counters and the table are outside live regions.                                       |

## 5. Libraries, tags and dependencies

| Project                    | Path                            | Tags                                                 | Responsibility                                                                                                                                                                                                                  |
| -------------------------- | ------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `market-producer-wasm`     | `libs/market/producer-wasm`     | `type:wasm`, `scope:market`                          | Rust crate: SplitMix64 PRNG, per-instrument price model, batch generation into linear memory. Nx targets: `build`, `test`, `lint` (clippy + rustfmt).                                                                           |
| `market-domain`            | `libs/market/domain`            | `type:domain`, `scope:market`                        | Symbols, record layout, settings model + defaults + pure validation, metric accumulator and snapshot, rate meter, worker protocol types. Framework-free.                                                                        |
| `market-producer`          | `libs/market/producer`          | `type:data-access`, `scope:market`, `runtime:worker` | Worker side: Wasm loader + adapter, drift-compensating scheduler with injectable clock, run lifecycle engine, thin `producer.worker.ts`, `createProducerWorker()` factory. Framework-free (lint-enforced via `runtime:worker`). |
| `market-data-access`       | `libs/market/data-access`       | `type:data-access`, `scope:market`                   | Root `MarketProducer` signal store: owns the single worker, commands, `runId` guard, rAF conflation, status and errors, bootstrap provider.                                                                                     |
| `market-ui`                | `libs/market/ui`                | `type:ui`, `scope:market`                            | Presentational metrics table, producer panel (status, stats, Pause/Resume), error alert with Retry, number formatting.                                                                                                          |
| `market-feature-dashboard` | `libs/market/feature-dashboard` | `type:feature`, `scope:market`                       | Routed dashboard page (`DASHBOARD_ROUTES`): table, Pause/Resume, status.                                                                                                                                                        |
| `market-feature-settings`  | `libs/market/feature-settings`  | `type:feature`, `scope:market`                       | Routed settings page (`SETTINGS_ROUTES`): Signal Forms draft, Apply, active run status and Retry.                                                                                                                               |
| `shared-ui`                | `libs/shared/ui`                | `type:ui`, `scope:shared`                            | Environment services (`ColorScheme`, `Language`), header switchers, translation catalogs and localized router titles.                                                                                                           |
| `shared-design-system`     | `libs/shared/design-system`     | `type:design-system`, `scope:shared`                 | `--tw-*` CSS tokens (primitive → semantic), light/dark, forced colors.                                                                                                                                                          |

The shell and charts share the language and colour scheme through `shared-ui`. `market-ui`
reuses `Intl.NumberFormat` instances until the locale changes, formatting visible instruments
once per snapshot in the table's `computed` view model.

```mermaid
graph TD
  web["apps/web (type:app)"] --> dash["market-feature-dashboard"]
  web --> settings["market-feature-settings"]
  web --> da["market-data-access"]
  web -. "asset copy" .-> wasm
  dash --> ui["market-ui"]
  dash --> da
  settings --> da
  settings --> domain["market-domain"]
  ui --> domain
  da --> producer["market-producer (runtime:worker)"]
  da --> domain
  producer --> domain
  producer -. "implicit: build .wasm" .-> wasm["market-producer-wasm (Rust)"]
  web --> sui["shared-ui (ColorScheme, Language)"]
  settings --> sui
  ui --> sui
  web --> ds["shared-design-system (CSS tokens)"]
```

New lint constraints in `eslint.config.mjs`: `scope:market` → `scope:market | scope:shared`;
`type:wasm` depends on nothing; `runtime:worker` bans `@angular/*` and `rxjs` (the worker bundle is
built without the Angular compiler, and must stay small).

## 6. Data flow

```mermaid
sequenceDiagram
  autonumber
  participant UI as Angular (main thread)
  participant Store as MarketProducer store
  participant W as Worker: ProducerEngine
  participant Wasm as Rust/Wasm generator
  UI->>Store: bootstrap (app initializer)
  Store->>W: new Worker() · start{runId:1, settings, seed}
  W->>Wasm: fetch + compile + instantiate (once per worker)
  W->>Wasm: init(instrumentCount, seed)
  W-->>Store: started{runId:1}
  loop every batchIntervalMs (drift-compensated, skip on overrun)
    W->>Wasm: generate(updatesPerBatch)
    Wasm-->>W: n records in linear memory (Int32Array view, zero-copy)
    W->>W: accumulator.addBatch(records)
    W-->>Store: snapshot{runId:1, totals, rows}
  end
  Store->>Store: keep latest snapshot, set signal once per animation frame
  Store-->>UI: signals → OnPush table re-render
  UI->>Store: apply(settings)
  Store->>W: start{runId:2, …}
  W-->>Store: (late) snapshot{runId:1}  ✗ dropped by runId guard
```

Why metrics live in the worker: it reads every update straight from Wasm memory, so no per-update
object or message ever exists. It posts **cumulative** snapshots, so the UI can drop all but the
latest one per frame and still reflect every trade (R36). The main thread does O(rows) work per
frame, independent of the generation rate (R37).

## 7. Wasm ABI and transport format

Plain C ABI, no wasm-bindgen: no glue code, a few-KB binary, zero-copy reads.

| Export                                          | Contract                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `memory`                                        | Linear memory.                                                                                          |
| `abi_version() -> u32`                          | Bumped on any breaking change; checked by the loader.                                                   |
| `init(instrument_count: u32, seed: u32) -> u32` | (Re)creates generator state. `0` = ok, `1` = instrument count outside 1–50.                             |
| `generate(batch_size: u32) -> u32`              | Writes `min(batch_size, 1000)` records into the output buffer and returns the count. `0` before `init`. |
| `buffer_ptr() -> *const i32`                    | Byte offset (a `u32` on wasm32) of the output buffer. Stable until the next `init`; null before it.     |

Record layout: 7 × `i32` (28 bytes), little-endian, consecutive records.

| Field | 0             | 1           | 2         | 3         | 4         | 5       | 6       |
| ----- | ------------- | ----------- | --------- | --------- | --------- | ------- | ------- |
| Value | instrument ix | price cents | trade qty | bid cents | ask cents | bid qty | ask qty |

JS reads the buffer through `new Int32Array(memory.buffer, ptr, n × 7)`. The view is re-created if
`memory.buffer` was replaced by a memory growth. The instrument is an index; the symbol list lives in
`market-domain` (presentation data stays out of the generator).

**Price model** (all integers, per instrument): bid does a relative random walk with steps
uniform in `±max(1, bid/1000)` cents (≤ 0.1 %), starting in [$20, $500] and clamped to
[$1.00, $99,900.00], so the ask stays below $100,000 (10⁷ cents). Spread is
`1 + uniform(0..=bid/2500)` cents, so bid < ask. Trade price is the bid or the ask with equal
probability. Trade quantity ∈ [1, 500], book quantities ∈ [0, 2,000]. The instrument is uniform
per update (repeats allowed). PRNG: SplitMix64 seeded from a `u32`; bounded draws use Lemire's
multiply-shift (bias ≤ 2⁻³², irrelevant here). No `rand`/`getrandom` dependency.

## 8. Worker message protocol

Discriminated unions in `market-domain`, every message tagged with `runId` (monotonic, starts at 1).

```ts
type ProducerCommand =
  | { type: 'start'; runId: number; settings: ProducerSettings; seed: number }
  | { type: 'pause'; runId: number }
  | { type: 'resume'; runId: number };

type ProducerEvent =
  | { type: 'started'; runId: number }
  | { type: 'snapshot'; runId: number; snapshot: MarketSnapshot }
  | { type: 'failed'; runId: number; error: ProducerError };
```

- The worker ignores `pause`/`resume` for a run other than its active one, and a `start` whose run
  was superseded while the Wasm module was still loading.
- The store ignores every event whose `runId` is not the active run.
- `ProducerError` is `{ code, message }`; the codes are listed in § 13.
- Snapshots are structured-cloned (≤ 50 rows, ≤ 20/s); transferables would not pay for themselves.

## 9. Numeric precision

| Quantity      | Representation                                                                                                       | Headroom at 20,000 updates/s (worst case: one instrument, max values) |
| ------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Prices        | `i32` cents in Wasm, `number` in JS                                                                                  | Below $100,000.00 = 10⁷ cents ≪ 2³¹                                   |
| Volume        | `number` (float64 integer)                                                                                           | 500 × 20,000 = 10⁷/s → 2⁵³ reached after ~28 years                    |
| Σ price × qty | per instrument: a `float64` integer while `Number.isSafeInteger` holds for the next sum, then folded into a `bigint` | unbounded, exact forever                                              |
| Total updates | `number`                                                                                                             | ~14,000 years                                                         |
| VWAP          | `notional / volume` in `bigint` for whole cents, plus `remainder / volume` for the fraction                          | relative error ~10⁻¹⁶; rounded to cents only by the formatter (R34)   |

One trade adds at most 10⁷ × 500 = 5 × 10⁹, so a fold into `bigint` happens about once per 1.8
million trades per instrument. The only other `bigint` work is one division per instrument per
snapshot (≤ 50 × 20/s). Tests cover a single trade above 2⁵³ and a cumulative sum passing 2⁵³.

## 10. Run lifecycle

```mermaid
stateDiagram-v2
  [*] --> initializing: bootstrap / apply / retry
  initializing --> running: started{runId}
  initializing --> error: worker or Wasm failure
  running --> paused: pause
  paused --> running: resume (re-baselined, no catch-up)
  running --> initializing: apply (new runId, totals cleared)
  paused --> initializing: apply (starts even if paused)
  running --> error: worker error / messageerror
  error --> initializing: retry / apply (new worker)
```

- **Startup:** an app initializer starts the producer with the defaults, whatever the first route
  (a deep link to `/settings` included) (R23).
- **Single producer:** the root store creates one worker for the app's lifetime. Apply reuses it
  (new run). A failure terminates it; Retry (or Apply) then starts exactly one replacement
  (R25, R39).
- **Apply:** new `runId`, rows reset to "no data" for the new instrument count, `start` sent;
  generation starts even if paused (R21, R22).
- **Pause/resume:** pause stops the scheduler, keeps the accumulator. Resume re-baselines the
  schedule, so the paused interval produces nothing (R15).
- **Cleanup:** the store terminates the worker on any failure and when the root injector is
  destroyed, detaching its handlers first, and cancels its pending animation frame. Inside the
  worker, `init` replaces the Rust state, and the scheduler timer is cleared on pause and on every
  new run (R39).

## 11. Scheduling

A drift-compensating scheduler (`market-producer`) with an injectable clock. Ticks are due at
`t₀ + k × interval`. After a tick it arms `setTimeout(nextDue − now)`. If `now` has already passed the
next slot (overrun, background throttling), it skips the missed slots instead of queueing them. It
runs in the worker, so the main thread's rendering can't delay generation and vice versa.

## 12. UI update strategy

- The store keeps the latest snapshot in a plain field and sets one signal per animation frame. The
  table updates at most once per frame, no matter how many snapshots arrive.
- Zoneless + OnPush. `@for (row of rows; track row.symbol)` keeps DOM rows stable.
- Semantic `<table>` with `caption`, `th scope`, fixed column widths and `tabular-nums` (no layout
  shift as digits change).
- No virtualization: at most 50 rows, far below the ~200-row threshold in `AGENTS.md`.
- At viewport width ≥ 80rem and height ≥ 44rem, the shell fills `100dvh`. A min-size-zero grid
  places the table at inline start and stacked charts at inline end. Only the table scrolls vertically.
  Smaller or shorter viewports use natural document scrolling, with charts above the table. The
  entire table panel is capped at `clamp(18rem, 60dvh, 32rem)`; rows scroll inside it, retaining
  horizontal scrolling, keyboard access and vertical scroll chaining at the table's edges.
- A local signal holds the symbol filter; a computed view trims it, matches case-insensitive
  substrings and formats only matching instruments. It never writes to the producer or charts.
  Clearing the filter restores the latest cumulative metrics, not values saved when rows were
  hidden. The labelled native search input (with a labelled clear button that returns focus to it) and result count stay outside the scrolling region;
  changing the query returns the table to its first result. Navigation discards this local filter.
- Modular Chart.js provides canvas plots, axes, responsive sizing and tooltips rather than a custom
  drawing engine (MIT dependency; no wrapper). `MarketCharts` owns two plots: selected-instrument
  last price versus run VWAP, and the latest per-instrument book imbalance. Currency values remain
  cents internally. The horizontal price axis is total run updates, not wall-clock time.
- Charts consume cumulative snapshots without modifying them. A leading/trailing 200 ms throttle
  bounds snapshot-driven redraws to 5 Hz while retaining the final snapshot when paused. Price
  buffers keep at most 120 samples; the book plot has at most 50 bars. No per-trade history, parsing
  or animations. A run/selection change clears sampled history immediately. Navigation destroys
  charts and cancels pending draws; returning starts a fresh local chart, not a new producer.
- `provideLanguage()` registers small, statically typed catalogs with `@ngx-translate/core` before
  rendering. `Language` selects the first supported `navigator.languages` entry (en-US fallback),
  follows `languagechange` and lets the user override it via `localStorage['tw-language']`.
  Choosing System removes the override. `<html lang dir>` sets the language and writing direction;
  logical CSS mirrors the layout for he-IL. `<bdi>` isolates symbols and signed values. The router
  `TitleStrategy` translates heading keys on navigation and language changes. Worker errors are
  translated by code, with original diagnostics available separately. Chart.js repaints labels,
  tooltips and axes in the new locale without clearing the samples or changing the USD denomination.
- Angular Router `withViewTransitions` skips the first navigation and falls back to ordinary
  navigation without browser support. Only `main` receives a transition name, and only when
  motion is allowed. Subsequent route activations move focus to `main`. `app-shell.spec` covers
  motion, mirrored layout, language persistence, live validation and state retention.
- Theme: a header radio group (`tw-color-scheme-switcher`) offers Light, Dark and
  "System (currently …)". `ColorScheme` (root service in `shared-ui`) owns `preference`, `system`
  and the computed `rendered` scheme. System is the default and saves nothing; Light and Dark are
  saved under `localStorage['tw-color-scheme']` and kept even if the OS later matches them. The
  service writes `<meta name="color-scheme">` (`light dark`, `light` or `dark`); global styles map it
  to the root `color-scheme` with `:has()`, so every `light-dark()` token follows. An inline script in
  `index.html` applies a saved choice before first paint; the `storage` event syncs other tabs.
  Blocked storage only loses persistence. It is an environment service, like CDK `Directionality`,
  so presentational components may read it.
- The header and chart panels use theme-aware `light-dark()` tokens (AA in both schemes). Canvas
  can't evaluate `var()`/`light-dark()`, so `MarketCharts` resolves each `--tw-chart-*` token through
  the canvas's computed `color` (the canvas opts out of forced colours, so that is what it paints).
  A change of `ColorScheme.rendered()` (OS or switcher) rebuilds both charts with the new palette and
  redraws the current snapshot, even while paused; history is kept.
- Both charts have accessible descriptions and textual legends; the table supplies exact metrics
  and neither chart is a live region. At chart-container width ≥ 42rem the panels form a row;
  below that they stack. Flow layouts reserve 20rem per chart panel, and canvas size containment
  prevents its intrinsic dimensions from growing the grid during resizes. No charts, stats, legends
  or labels are hidden on small screens; stats also stack on narrow phones.
- Measured updates/s: a trailing 1-second window computed in the worker (domain `RateMeter`).
- Performance check (production build, Chrome trace, maximum settings 50 × 1,000 every 50 ms,
  after filling the chart buffers): 160,000 updates in 8 seconds of table scrolling. Longest of
  3,285 main-thread tasks: 3.8 ms; no tasks over 50 ms. Frame p95: 16.7 ms, max: 16.8 ms.
  Settings typing input delay: at most 2.1 ms. Earlier worker profiling measured ~0.23 ms per
  batch (~0.5 % busy). These are local observations, not a hardware-independent guarantee.
- Accessibility: the short producer state line and filter result count use `role="status"`; live
  metrics and producer counters are not live regions. The filter count does not change on price
  ticks. Inline form errors reserve their line, so showing one on blur never moves Apply
  between mousedown and mouseup (which would swallow the click). Navigation links use
  `aria-current="page"`; every route has a title.

## 13. Errors and cleanup

| Failure                              | Detected in             | Surfaced as                                                         |
| ------------------------------------ | ----------------------- | ------------------------------------------------------------------- |
| `new Worker()` throws                | store                   | `worker-unavailable`: "The producer worker could not be started: …" |
| Worker script fails / uncaught error | store (`error` event)   | `worker-crashed`: "The producer worker stopped: …"                  |
| Undecodable message                  | store (`messageerror`)  | `message-corrupted`                                                 |
| `.wasm` HTTP error / network failure | worker (loader)         | `wasm-fetch` (with HTTP status)                                     |
| Compile failure                      | worker (loader)         | `wasm-compile`                                                      |
| Instantiate / missing export / ABI   | worker (loader/adapter) | `wasm-instantiate` / `wasm-abi`                                     |
| Invalid settings (defense in depth)  | worker (engine)         | `invalid-settings`                                                  |
| Trap while generating a batch        | worker (adapter/engine) | `generator-failed`                                                  |

Worker-side failures arrive as a `failed` event. Every error puts the store in `error` with a
human-readable message and a **Retry** action, on both pages, and terminates the worker.

## 14. Test strategy and traceability

The full table (R-id → implementation → test) is in § 16. Strategy:

| Layer          | Tooling                                                 | What                                                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust generator | `cargo test`                                            | batch sizes, invariants over many seeded batches, continuity/bounded steps, determinism, reset                                                                                                                                                                                                                                      |
| Wasm contract  | Vitest (node) executing the built `.wasm`               | ABI version, layout, invariants through the real binary; `test` depends on the Wasm `build`                                                                                                                                                                                                                                         |
| Domain         | Vitest (node)                                           | worked example, zero denominators, before-data, isolation, repeats in a batch, precision/headroom, settings boundaries (`it.each`)                                                                                                                                                                                                  |
| Engine         | Vitest (node) + fake timers + fake generator            | pause/resume keeps totals and generates nothing while paused, stale commands, overrun skip, errors                                                                                                                                                                                                                                  |
| Store          | Vitest (jsdom) + DI fake worker factory                 | stale events dropped, Apply resets and starts a paused producer, rAF conflation, errors + Retry, cleanup                                                                                                                                                                                                                            |
| Features/UI    | Vitest + TestBed + `RouterTestingHarness`               | rendering, formatting, Pause/Resume, validation, Apply, single producer; symbol filtering, empty results, current hidden-row metrics, scroll reset; chart throttle, bounded history, run/selection reset, colour-scheme repaint and cleanup; theme service (saved/invalid/blocked storage, system changes, other tabs) and switcher |
| E2E            | Playwright, real worker + Wasm, Chromium/Firefox/WebKit | streaming, pause/navigation, Apply, invalid form, Wasm failure + Retry; chart selection, view-only table filtering, three layouts at eight viewport sizes, table height limits and scroll chaining; axe in both themes; chart colours repaint on a live OS or switcher change; saved theme survives reload, System clears it        |

No test waits on real time: clocks, schedulers, frames and the worker factory are injectable.

## 15. CI/CD and hosting

- **Toolchain:** `libs/market/producer-wasm/rust-toolchain.toml` pins the channel, the
  `wasm32-unknown-unknown` target, `rustfmt` and `clippy`; rustup installs them on first use. The
  Wasm build is an Nx target with declared inputs and outputs, so it is cached like everything else.
- **CI** (`ci.yml`): Node + Rust toolchain + Cargo cache, then `nx format:check` and
  `nx affected -t lint typecheck test build e2e` (e2e in 3 browsers).
- **Deploy** (`deploy.yml`, every push to `main`): unit tests + production build with
  `--base-href /tradeweb/`, SPA entry points, then `upload-pages-artifact` + `deploy-pages`.
  Unit tests and the production build (compile, template type-check, budgets) block deployment;
  lint and multi-browser e2e run in CI in parallel and don't, to keep push-to-live under 2 minutes
  (86–113 s measured) during a live interview. A post-deploy smoke step checks that the
  `/settings` deep link loads and that `.wasm` is served as `application/wasm`.
- **Hosting:** GitHub Pages with the "GitHub Actions" source. The project site inherits the owner's
  custom domain: <https://bullwinkle.js.org/tradeweb/> (http redirects to https). Pages has no SPA
  rewrites, so the build adds `dashboard.html` and `settings.html` (deep links answer 200) and
  `404.html` (anything else still boots the app).
- **Caching:** JS and CSS are content-hashed. `wasm/market-producer.wasm` is not, and Pages sends
  `max-age=600`, so the worker fetches it with `cache: 'no-cache'` (a 304 when unchanged). After a
  deploy, new worker code never runs against a stale cached module.

## 16. Traceability

Paths are relative to `libs/market/` unless they start with `apps/`. Test names are quoted from the
specs, most of which also carry the R-ids in their titles; `cargo` tests live in
`producer-wasm/src/*.rs`. "e2e" means `apps/web-e2e/src/market.spec.ts` (real worker + Wasm, three
browsers).

| Id      | Implementation                                                                                                                  | Tests                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1      | `apps/web/src/app/app.routes.ts` lazy-loads `DASHBOARD_ROUTES` and `SETTINGS_ROUTES`                                            | `dashboard.routes.spec.ts`, `settings.routes.spec.ts`; `app.spec.ts` "redirects unknown URLs to the dashboard"; e2e `app-shell.spec.ts`                                                                                       |
| R2      | `producer-wasm/src/{lib,generator,rng}.rs` (Rust, C ABI)                                                                        | all `cargo` tests; `wasm-generator.spec.ts` runs the compiled module                                                                                                                                                          |
| R3      | `producer/producer-worker.ts` (`createProducerWorker`), `producer.worker.ts`, `connect-producer.ts`, `load-market-generator.ts` | `producer-worker.spec.ts`; `producer.worker.spec.ts` "streams snapshots from the compiled generator, …"; e2e streaming                                                                                                        |
| R4      | `domain/instruments.ts`; `ui/market-table` (`@for … track symbol`)                                                              | `instruments.spec.ts`; `dashboard-page.spec.ts` "shows one row per default instrument, …"; e2e streaming                                                                                                                      |
| R5–R9   | `domain/market-accumulator.ts` (`addBatch`, `metrics`)                                                                          | `market-accumulator.spec.ts`: "reproduces the worked example …", "accumulates volume and VWAP across batches", "counts every trade of an instrument repeated within a batch …"                                                |
| R10     | `domain/market-metrics.ts` (`emptySnapshot`); the store starts from it                                                          | `market-accumulator.spec.ts` and `market-metrics.spec.ts` "… unavailable values and zero volume …"; `market-producer.spec.ts`, `market-table.spec.ts`, `dashboard-page.spec.ts` (R10)                                         |
| R11     | `vwap()` and `imbalance()` return `null`; `ui/not-available` renders "—"                                                        | "reports no VWAP while the traded volume is zero", "reports no imbalance when both book quantities are zero"; `not-available.spec.ts`; `dashboard-page.spec.ts` (R11)                                                         |
| R12     | `ui/format.ts` (`formatCents`, `formatImbalance`)                                                                               | `format.spec.ts`; `market-table.spec.ts` "formats the worked example"; e2e streaming                                                                                                                                          |
| R13     | `ui/producer-panel`; store `pause()` / `resume()`                                                                               | `producer-panel.spec.ts`; `dashboard-page.spec.ts`; `market-producer.spec.ts` "pause and resume"; e2e pause                                                                                                                   |
| R14     | store `status`, `updatesPerSecond`; `ui/producer-panel`                                                                         | `market-producer.spec.ts` "is initializing until the worker reports the run started, then running"; `rate-meter.spec.ts`                                                                                                      |
| R15     | `producer/batch-scheduler.ts`, `producer-engine.ts`                                                                             | "resumes one interval after start, without catching up on the stopped period"; "pauses without losing totals and generates nothing for the paused interval"; store "keeps values and totals while paused, …"; e2e pause       |
| R16     | accumulator + `format.ts`                                                                                                       | "reproduces the worked example from the specification"; "formats the worked example"                                                                                                                                          |
| R17     | `domain/producer-settings.ts` (`SETTING_RULES`, `DEFAULT_SETTINGS`, `validateSetting`); `feature-settings/settings-form.ts`     | boundary tables in `producer-settings.spec.ts` and `settings-form.spec.ts` (0/1/50/51, 0/1/1000/1001, 49/50/2000/2001); `settings-page.spec.ts`; e2e invalid settings                                                         |
| R18     | integer rule in `validateSetting`, reused by the form schema and the engine                                                     | "rejects a value that is %s"; "rejects %s (R17, R18)" (decimal, NaN, empty); "explains an empty value"                                                                                                                        |
| R19     | `Generator::next_update` picks the instrument per update; `nominalUpdatesPerSecond`                                             | `instruments_repeat_within_a_batch_and_all_get_picked`; "picks instruments per update, with repeats within a batch"; "computes the nominal rate across all instruments …"                                                     |
| R20     | `settings-page`: local Signal Forms draft; `apply()` is the only producer call                                                  | "does not touch the producer while editing"; "discards edits or restores the defaults without applying"; e2e invalid settings                                                                                                 |
| R21     | store `apply()` resets the snapshot; engine `start` builds a new generator and accumulator                                      | "clears the previous run's values and totals"; "replaces a paused run with fresh generator state and totals on start"; `settings-page.spec.ts` (R21, R22); e2e apply                                                          |
| R22     | store `#startRun`; engine `start`                                                                                               | "runs the new run even when the previous run was paused"; e2e apply                                                                                                                                                           |
| R23     | `provideMarketProducer()` (app initializer); `DEFAULT_SETTINGS`                                                                 | "starts the producer on a deep link to the settings page"; "starts run 1 with the default settings in a single worker"                                                                                                        |
| R24     | root store, independent of routed components                                                                                    | `app.spec.ts` "keeps one producer and its paused run across navigation"; e2e pause                                                                                                                                            |
| R25     | one worker per store; `PRODUCER_WORKER_FACTORY` token                                                                           | `app.spec.ts` (counting fake factory)                                                                                                                                                                                         |
| R26     | store `#handle` drops events of other runs; engine ignores stale `start`/`pause`/`resume`                                       | `market-producer.spec.ts` "previous runs"; "rejects late results from the replaced run"; "ignores pause and resume for a previous run"; "ignores a start that is not newer than the latest one"                               |
| R27     | No storage APIs (deliberately)                                                                                                  | n/a                                                                                                                                                                                                                           |
| R28     | `generator.rs` `Update` (7 × `i32`); `domain/market-update.ts` layout                                                           | "packs fields in the order the Rust generator writes them"; `every_update_satisfies_the_market_invariants`                                                                                                                    |
| R29     | `Generator.bids`                                                                                                                | `prices_evolve_in_bounded_steps_across_batches`; "keeps state between calls: two batches continue one sequence"                                                                                                               |
| R30     | `Generator::generate`                                                                                                           | `generates_exactly_the_requested_batch_size`, `caps_oversized_batches_at_the_maximum`; "returns exactly %i updates per batch"                                                                                                 |
| R31     | `max_step` bounded random walk                                                                                                  | `prices_actually_move`; "evolves each bid from its previous value in steps of at most 0.1 % (min 1 cent)"                                                                                                                     |
| R32     | `next_update` (clamp, spread ≥ 1, price ∈ {bid, ask})                                                                           | `every_update_satisfies_the_market_invariants`, `clamps_the_bid_at_the_floor`/`_ceiling`; "keeps every update valid over many seeded batches"                                                                                 |
| R33     | `rng.rs` (SplitMix64) and the model in Rust; JS only passes a seed                                                              | `rng.rs` tests; `is_deterministic_per_seed`; "is deterministic per seed and differs across seeds"                                                                                                                             |
| R34     | integer cents end to end; rounding only in `format.ts`                                                                          | `format.spec.ts`; "keeps VWAP exact …" (two precision tests)                                                                                                                                                                  |
| R35     | `MarketAccumulator` keeps O(instruments) state; Rust reuses one buffer                                                          | by construction; `keeps_the_buffer_address_stable_across_batches`                                                                                                                                                             |
| R36     | one cumulative snapshot per batch; rAF conflation (`#queue`)                                                                    | "starts a run and emits one cumulative snapshot per batch"; "renders only the latest of several snapshots received within one frame"                                                                                          |
| R37     | metrics in the worker, conflated rendering, bounded charts, responsive sizing and local table filtering (§ 12)                  | `market-table.spec` (filtering and current metrics); `market-charts.spec` (draw throttle); `market.spec` (responsive height limits, scroll chaining, filtering, chart selection); maximum-load DevTools trace (§ 12)          |
| R38     | `ProducerFailure` codes (§ 13); `ui/producer-error-alert`; Retry                                                                | `market-producer.spec.ts` "errors"; `load-market-generator.spec.ts`; `wasm-generator.spec.ts` ABI checks; `producer-error-alert.spec.ts`; Retry in both page specs; e2e broken Wasm                                           |
| R39     | store `#fail`, `#terminateWorker`, `DestroyRef`; scheduler `stop()`; Rust `init` replaces state                                 | "terminates the worker and cancels the pending frame when the app is destroyed"; "reports a failed run and terminates its worker"; "stops ticking when stopped, …"; `init_rejects_invalid_instrument_counts_and_clears_state` |
| R40–R43 | the tests above (R5–R11, R16; R17–R22; R15, R26; R30, R32)                                                                      |                                                                                                                                                                                                                               |
| R44     | injectable `Clock`, `PRODUCER_WORKER_FACTORY`, `PRODUCER_SEED`; fixed seeds                                                     | `vi.useFakeTimers()` and `data-access/testing` fake worker; no real-time waits in unit tests                                                                                                                                  |
| R45     | this repository, `README.md`                                                                                                    |                                                                                                                                                                                                                               |
| R46     | `.github/workflows/deploy.yml`                                                                                                  | its post-deploy smoke step                                                                                                                                                                                                    |
| R47     | public repository, GitHub Pages                                                                                                 | live URL checked in a browser                                                                                                                                                                                                 |
