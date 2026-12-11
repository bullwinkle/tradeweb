# Architecture

Design record for the realtime fintech dashboard ([requirements](requirements.md)). It covers the
requirement analysis, the architecture decisions and their trade-offs, and a traceability table from
every requirement to its implementation and tests.

## 1. Requirement checklist

Every "must", metric rule and edge case from the spec, numbered for traceability (§ 14).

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
| Float precision of cumulative sums                                                                                                   | Exact accumulation: bounded per-batch partials in `float64`, cumulative notional in `bigint` (§ 9).                                                            |
| Main-thread jank at 20k updates/s                                                                                                    | Aggregation in the worker; cumulative snapshots; rAF conflation; no per-update objects or messages.                                                            |
| Late events from a previous run corrupt a new run                                                                                    | Monotonic `runId` on every command and event; guarded in both the store and the engine.                                                                        |
| Extra producers on navigation                                                                                                        | One root-level store owns the only worker; tested with a counting fake factory.                                                                                |
| Rust/Wasm toolchain drift between laptops and CI                                                                                     | The crate's `rust-toolchain.toml` pins channel, target and components. Nx caches the Wasm build by its inputs.                                                 |
| Pages requires a public repository on GitHub Free                                                                                    | The owner made the repository public and enabled Pages; until then the deploy built but skipped publishing.                                                    |
| Screen-reader noise from a fast-changing live region                                                                                 | Only the state word lives in `role="status"`; counters and the table are outside live regions.                                                                 |

## 5. Libraries, tags and dependencies

| Project                    | Path                            | Tags                                                 | Responsibility                                                                                                                                                                                                                  |
| -------------------------- | ------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `market-producer-wasm`     | `libs/market/producer-wasm`     | `type:wasm`, `scope:market`                          | Rust crate: SplitMix64 PRNG, per-instrument price model, batch generation into linear memory. Nx targets: `build`, `test`, `lint` (clippy + rustfmt).                                                                           |
| `market-domain`            | `libs/market/domain`            | `type:domain`, `scope:market`                        | Symbols, record layout, settings model + defaults + pure validation, metric accumulator and snapshot, rate meter, worker protocol types. Framework-free.                                                                        |
| `market-producer`          | `libs/market/producer`          | `type:data-access`, `scope:market`, `runtime:worker` | Worker side: Wasm loader + adapter, drift-compensating scheduler with injectable clock, run lifecycle engine, thin `producer.worker.ts`, `createProducerWorker()` factory. Framework-free (lint-enforced via `runtime:worker`). |
| `market-data-access`       | `libs/market/data-access`       | `type:data-access`, `scope:market`                   | Root `MarketProducer` signal store: owns the single worker, commands, `runId` guard, rAF conflation, status and errors, bootstrap provider.                                                                                     |
| `market-ui`                | `libs/market/ui`                | `type:ui`, `scope:market`                            | Presentational metrics table, status display, formatting pipes.                                                                                                                                                                 |
| `market-feature-dashboard` | `libs/market/feature-dashboard` | `type:feature`, `scope:market`                       | Routed dashboard page (`DASHBOARD_ROUTES`): table, Pause/Resume, status.                                                                                                                                                        |
| `market-feature-settings`  | `libs/market/feature-settings`  | `type:feature`, `scope:market`                       | Routed settings page (`SETTINGS_ROUTES`): Signal Forms draft, Apply.                                                                                                                                                            |
| `shared-design-system`     | `libs/shared/design-system`     | `type:design-system`, `scope:shared`                 | `--tw-*` CSS tokens (primitive → semantic), light/dark, forced colors.                                                                                                                                                          |

No `shared/ui` or `shared/util-*`: nothing is reused across scopes yet, so they would not earn
their place. Formatting lives in `market-ui` as pure functions behind pure pipes.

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
    W->>W: accumulator.applyBatch(view, n)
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
| `buffer_ptr() -> u32`                           | Byte offset of the output buffer (stable after `init`).                                                 |

Record layout: 7 × `i32` (28 bytes), little-endian, consecutive records.

| Field | 0             | 1           | 2         | 3         | 4         | 5       | 6       |
| ----- | ------------- | ----------- | --------- | --------- | --------- | ------- | ------- |
| Value | instrument ix | price cents | trade qty | bid cents | ask cents | bid qty | ask qty |

JS reads the buffer through `new Int32Array(memory.buffer, ptr, n × 7)`. The view is re-created if
`memory.buffer` was replaced by a memory growth. The instrument is an index; the symbol list lives in
`market-domain` (presentation data stays out of the generator).

**Price model** (all integers, per instrument): bid does a relative random walk with steps
uniform in `±max(1, bid/1000)` cents (≤ 0.1 %), clamped to [$1.00, $100,000.00]. Spread is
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
  | { type: 'error'; runId: number; error: ProducerError };
```

- The worker ignores `pause`/`resume` for a run other than its active one, and a `start` whose run
  was superseded while the Wasm module was still loading.
- The store ignores every event whose `runId` is not the active run.
- Snapshots are structured-cloned (≤ 50 rows, ≤ 20/s); transferables would not pay for themselves.

## 9. Numeric precision

| Quantity      | Representation                                                                                         | Headroom at 20,000 updates/s (worst case: one instrument, max values) |
| ------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Prices        | `i32` cents in Wasm, `number` in JS                                                                    | Max $100,000.00 = 10⁷ cents ≪ 2³¹                                     |
| Volume        | `number` (`Float64Array`)                                                                              | 500 × 20,000 = 10⁷/s → 2⁵³ reached after ~28 years                    |
| Σ price × qty | per batch: `Float64Array` partials (≤ 1,000 × 10⁷ × 500 = 5 × 10¹² < 2⁵³, exact); cumulative: `bigint` | unbounded, exact forever                                              |
| Total updates | `number`                                                                                               | ~14,000 years                                                         |
| VWAP          | `Number(notional) / volume`, fractional cents                                                          | relative error ~10⁻¹⁶; rounded to cents only by the formatter (R34)   |

The partial-then-bigint fold costs ≤ 50 bigint additions per batch, instead of one per update.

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
  error --> initializing: retry (terminate + new worker) / apply
```

- **Startup:** an app initializer starts the producer with the defaults, whatever the first route
  (a deep link to `/settings` included) (R23).
- **Single producer:** the root store creates one worker for the app's lifetime. Apply reuses it
  (new run); only Retry terminates and replaces it (R25, R39).
- **Apply:** new `runId`, rows reset to "no data" for the new instrument count, `start` sent;
  generation starts even if paused (R21, R22).
- **Pause/resume:** pause stops the scheduler, keeps the accumulator. Resume re-baselines the
  schedule, so the paused interval produces nothing (R15).
- **Cleanup:** the store terminates the worker on Retry and when the root injector is destroyed, and
  cancels its pending animation frame. Inside the worker, `init` replaces the Rust state, and the
  scheduler timer is cleared on pause and on every new run (R39).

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
- Measured updates/s: a trailing 1-second window computed in the worker (domain `RateMeter`).
- Accessibility: only the state word is in `role="status"`; the table and the counters are not live
  regions. Navigation links use `aria-current="page"`; every route has a title.

## 13. Errors and cleanup

| Failure                              | Detected in             | Surfaced as                                                          |
| ------------------------------------ | ----------------------- | -------------------------------------------------------------------- |
| `new Worker()` throws                | store                   | `worker-unavailable`: "The market data worker could not be started." |
| Worker script fails / uncaught error | store (`error` event)   | `worker-crashed`                                                     |
| Undecodable message                  | store (`messageerror`)  | `worker-message`                                                     |
| `.wasm` HTTP error / network failure | worker (loader)         | `wasm-fetch` (with HTTP status)                                      |
| Compile failure                      | worker (loader)         | `wasm-compile`                                                       |
| Instantiate / missing export / ABI   | worker (loader/adapter) | `wasm-instantiate` / `wasm-abi`                                      |
| Invalid settings (defense in depth)  | worker (engine)         | `invalid-settings`                                                   |

Every error puts the store in `error` with a human-readable message and a **Retry** action.

## 14. Test strategy and traceability

The full table (R-id → implementation → test) is maintained in § 16 as slices land. Strategy:

| Layer          | Tooling                                      | What                                                                                                                               |
| -------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Rust generator | `cargo test`                                 | batch sizes, invariants over many seeded batches, continuity/bounded steps, determinism, reset                                     |
| Wasm contract  | Vitest (node) executing the built `.wasm`    | ABI version, layout, invariants through the real binary; `test` depends on the Wasm `build`                                        |
| Domain         | Vitest (node)                                | worked example, zero denominators, before-data, isolation, repeats in a batch, precision/headroom, settings boundaries (`it.each`) |
| Engine         | Vitest (node) + fake timers + fake generator | pause/resume keeps totals and generates nothing while paused, stale commands, overrun skip, errors                                 |
| Store          | Vitest (jsdom) + DI fake worker factory      | stale events dropped, Apply resets and starts a paused producer, rAF conflation, errors + Retry, cleanup                           |
| Features/UI    | Vitest + TestBed + `RouterTestingHarness`    | rendering, formatting, Pause/Resume, form validation messages, Apply, navigation creates no producers                              |
| E2E            | Playwright, real worker + Wasm               | rows + values, pause freezes volume, Apply 3 instruments, navigation keeps state, axe                                              |

No test waits on real time: clocks, schedulers, frames and the worker factory are injectable.

## 15. CI/CD and hosting

- **Toolchain:** `libs/market/producer-wasm/rust-toolchain.toml` (channel, `wasm32-unknown-unknown`, `rustfmt`, `clippy`).
  The Wasm build is an Nx target with declared inputs/outputs, so it is cached like everything else.
- **CI** (`ci.yml`): Node + Rust toolchain + Cargo cache, then `nx affected -t lint typecheck test
build e2e` (3 browsers).
- **Deploy** (`deploy.yml`, every push to `main`): unit tests + production build with
  `--base-href /tradeweb/`, `404.html` SPA fallback, then `upload-pages-artifact` + `deploy-pages`.
  Unit tests and the production build (compile, template type-check, budgets) block deployment;
  lint and multi-browser e2e run in CI in parallel and don't, to keep push-to-live at about 3
  minutes during a live interview. A post-deploy smoke step checks that the `/settings` deep link
  loads and that `.wasm` is served as `application/wasm`.
- **Hosting:** GitHub Pages with the "GitHub Actions" source. The project site inherits the owner's
  custom domain: <https://bullwinkle.js.org/tradeweb/> (http redirects to https). Pages has no SPA
  rewrites, so the build adds `dashboard.html` and `settings.html` (deep links answer 200) and
  `404.html` (anything else still boots the app).
- **Caching:** JS and CSS are content-hashed. `wasm/market-producer.wasm` is not, and Pages sends
  `max-age=600`, so the worker fetches it with `cache: 'no-cache'` (a 304 when unchanged). After a
  deploy, new worker code never runs against a stale cached module.

## 16. Traceability

Filled in as slices land.
