# TradeWeb — Agent Guide

Canonical instructions for every AI agent (Copilot, Claude, Codex, …). `CLAUDE.md` and
`.github/copilot-instructions.md` only point here. Path-specific rules live in
`.github/instructions/*.instructions.md`. **Read the matching file before editing those paths:**

| Editing                                      | Read                                              |
| -------------------------------------------- | ------------------------------------------------- |
| Angular code (`*.ts`, `*.html` in apps/libs) | `.github/instructions/angular.instructions.md`    |
| Unit tests (`*.spec.ts`)                     | `.github/instructions/unit-tests.instructions.md` |
| E2E tests (`apps/*-e2e/**`)                  | `.github/instructions/e2e-tests.instructions.md`  |
| Styles (`*.css`)                             | `.github/instructions/styles.instructions.md`     |
| Rust (`*.rs`, the Wasm producer)             | `.github/instructions/rust.instructions.md`       |

## Context

Interview test task for **TradeWeb**: a UI-heavy Angular application with **real-time data**, **complex
graphics** and **very large lists**. Optimise for correctness, smooth 60 fps under load, small bundles,
testability and clear domain boundaries. The quality bar is senior/staff level: the code will be read by
the people hiring us.

**What is built:** a live market dashboard and a producer settings page. Simulated market updates come
from a Rust → WebAssembly generator (`libs/market/producer-wasm`) running in a module Web Worker. The
task is in `docs/requirements.md` (verbatim). Requirement ids (R1–R47), assumptions, decisions and the
traceability table (R-id → code → tests) are in `docs/architecture.md`. Keep it in sync with the code,
and put the R-ids a test proves in its title, e.g. `it('… (R26)')`.

## Working agreement

1. **Analyse** the requirements first: list assumptions, edge cases, data volumes and update rates.
2. **Design** before coding: domain model, libraries (type and scope), data flow, rendering and
   performance strategy. Present the design for non-trivial work.
3. **Scaffold the architecture first** with generators: empty, compiling, tested libraries wired into
   the app. **Then** fill in implementation details.
4. Work in **small vertical slices**. Every slice ends green on the Definition of Done.
5. **Never weaken a quality gate** (lint rule, coverage threshold, bundle budget, TS/Angular strictness)
   to make something pass. Fix the code. If a rule is genuinely wrong, change it once, centrally, with a
   justification comment.
6. Prefer platform and framework features over dependencies. Every new dependency must be justified.

## Environment

- **Node `24.24.0`** (`.nvmrc`, `engine-strict`) and **npm 11** (`packageManager`). Run `nvm use` first.
  Older Node makes `npm ci` fail by design.
- npm's **`allowScripts`** policy (package.json) blocks unknown install scripts. If a new dependency needs
  one, run `npm install-scripts approve <pkg>` (or `deny`) and commit the change.
- **Rust** via rustup. `libs/market/producer-wasm/rust-toolchain.toml` pins the channel, the
  `wasm32-unknown-unknown` target, `rustfmt` and `clippy`; rustup installs them on first use. No
  wasm-pack, wasm-bindgen or wasm-opt.
- Run tasks **through Nx** (`npx nx …`). In agent shells prefer `NX_DAEMON=false`. Use `npx nx reset`
  if the cache or project graph looks stale.
- Pre-commit hook (husky + lint-staged) runs ESLint `--fix` and Prettier on staged files.

## Commands

| Goal                                | Command                                                             |
| ----------------------------------- | ------------------------------------------------------------------- |
| Dev server (http://localhost:4200)  | `npm start`                                                         |
| One target of one project           | `npx nx <lint\|typecheck\|test\|build\|e2e> <project>`              |
| Focused unit run (no coverage gate) | `npx nx test <project> -c no-coverage -- <file-filter> -t "<name>"` |
| Unit tests in watch mode (humans)   | `npx nx test <project> -c no-coverage -- --watch`                   |
| E2E, Chromium, reuses dev server    | `npx nx e2e web-e2e`                                                |
| E2E, all browsers, production build | `npm run e2e:all`                                                   |
| Only what changed                   | `npm run affected`                                                  |
| Format / check formatting           | `npm run format` / `npm run format:check`                           |
| **Definition of Done gate**         | **`npm run verify`**                                                |
| Inspect a project's real targets    | `npx nx show project <project> --json`                              |
| Rebuild the Wasm module             | `npx nx build market-producer-wasm`                                 |
| Rust tests / `fmt` + `clippy`       | `npx nx test market-producer-wasm` / `npx nx lint …`                |

Targets per project are inferred: `lint` (ESLint, typed, `--max-warnings=0`), `typecheck` (`ngc --noEmit`
for Angular projects: sources, specs and templates; `tsc` otherwise), `test` (Vitest with coverage),
`build`, `e2e` (Playwright). The Rust crate declares its targets in `project.json` (`cargo build` for
`wasm32-unknown-unknown`, `cargo test`, `cargo fmt --check` + `clippy -D warnings`), cached on its
sources. `web:build`, `web:serve` and `market-producer:test` depend on the Wasm build.

## Definition of Done

- `npm run verify` is green: format, lint (0 warnings), typecheck, unit tests with coverage
  **≥ 85% statements / 80% branches / 85% functions / 85% lines per project**, production build within
  budgets, e2e (axe-clean, no console errors).
- New behaviour has unit tests. User-visible flows have e2e tests.
- No `any`, no non-null `!` (allowed only in specs), no focused or skipped tests, no unexplained
  `eslint-disable`.
- Public APIs (`src/index.ts`) are minimal and intentional. Generator placeholders are deleted.
- Docs (README, this file, instruction files) are updated when a convention changes.

## Architecture

Nx monorepo, domain-driven, with a **thin app**: all logic and reusable code lives in libraries.

```
apps/
  web/                    type:app       bootstrap, providers, top-level lazy routes, global styles
  web-e2e/                type:e2e       Playwright
libs/
  shared/
    design-system/        type:design-system  tokens (TS + CSS custom properties), themes; framework-agnostic
    ui/                   type:ui        generic presentational Angular components
    util-<name>/          type:util      pure TS helpers (math, time, collections, formatting)
  <domain>/               e.g. market-data, trading, portfolio
    domain/               type:domain    framework-agnostic model, value objects, pure algorithms
    data-access/          type:data-access  transport (WebSocket/HTTP), adapters, signal stores
    feature-<name>/       type:feature   routed smart components; composes ui + data-access
    ui/                   type:ui        domain-specific presentational components
tools/                    type:tooling   local Nx plugins and scripts
```

**Allowed dependencies** (enforced by `@nx/enforce-module-boundaries` in `eslint.config.mjs`):

| Tag                  | May depend on                                         | Framework-free                |
| -------------------- | ----------------------------------------------------- | ----------------------------- |
| `type:app`           | feature, ui, data-access, domain, util, design-system |                               |
| `type:feature`       | ui, data-access, domain, util, design-system          |                               |
| `type:ui`            | ui, domain, util, design-system                       |                               |
| `type:data-access`   | data-access, domain, util                             |                               |
| `type:domain`        | domain, util                                          | ✅ no `@angular/*`, no `rxjs` |
| `type:util`          | util                                                  | ✅                            |
| `type:design-system` | design-system                                         | ✅                            |
| `type:e2e`           | domain, util (e.g. shared fixtures and builders)      |                               |
| `type:wasm`          | nothing (loaded by URL at runtime, never imported)    | ✅ Rust                       |
| `runtime:worker`     | (extra tag) no `@angular/*`, `rxjs` or `zone.js`      | ✅                            |
| `scope:<domain>`     | same scope + `scope:shared`                           |                               |

Rules:

- Every project has exactly one `type:*` tag. Every library also has one `scope:*` tag. **A new scope
  needs a new `depConstraints` entry** in `eslint.config.mjs`.
- Libraries are **non-buildable** and consumed from source via `@tradeweb/<project-name>` path aliases.
  The public API is `src/index.ts` only. No deep imports.
- Feature libraries export their routes (`export const <FEATURE>_ROUTES: Routes`). The app lazy-loads
  them with `loadChildren`.
- Selector prefixes: `app-` in `apps/web`, `tw-` in libraries.
- Code bundled into a Web Worker carries `runtime:worker`. The
  `new Worker(new URL('./x.worker', import.meta.url), { type: 'module' })` call must sit next to the
  worker file, so the library exports a factory (`createProducerWorker`) that callers inject through
  a DI token.

### Generators (always use them; never hand-craft project config)

Defaults in `nx.json`: strict, zoneless, CSS, ESLint, Vitest (Analog) for Angular, Vitest (node) for TS libs.

```sh
# Framework-agnostic libs: domain, util, design-system
npx nx g @nx/js:library libs/<scope>/domain --name=<scope>-domain --tags=type:domain,scope:<scope>
npx nx g @nx/js:library libs/shared/design-system --name=shared-design-system --tags=type:design-system,scope:shared

# Angular libs: feature, ui, data-access
npx nx g @nx/angular:library libs/<scope>/feature-<x> --name=<scope>-feature-<x> --prefix=tw --tags=type:feature,scope:<scope>
npx nx g @nx/angular:library libs/<scope>/data-access --name=<scope>-data-access --prefix=tw --tags=type:data-access,scope:<scope>

# Building blocks inside a lib (path without extension; file names follow the Angular style guide)
npx nx g @nx/angular:component libs/<scope>/ui/src/lib/price-cell/price-cell
npx nx g @schematics/angular:service quote-stream --project=<scope>-data-access --path=libs/<scope>/data-access/src/lib/quote-stream
```

After generating: delete placeholder files, export the real API from `src/index.ts`, then run
`npx nx lint <project> --fix && npx nx run-many -t typecheck test -p <project>`. Generated
placeholder specs may trip strict lint rules, such as `vitest/prefer-to-be`.

## Real-time & rendering performance playbook

The app is zoneless and every component is OnPush (Angular 22 default). Rendering is driven only by
signals. Use this toolbox deliberately and measure (Chrome DevTools Performance panel, long tasks, INP)
before and after.

- **Ingest at the edge, render on a budget.** WebSocket/RxJS streams live in `data-access`. Coalesce
  high-frequency ticks (e.g. buffer per animation frame or every N ms) into **one signal update per
  frame**. Never write a signal per message.
- **Immutable, structurally shared state.** Update only what changed and keep object identity for
  unchanged rows, so `computed` and `@for` can skip work. Pass custom `equal` to signals where it saves work.
- **Coarse-grained signals for collections, fine-grained for hot cells.** Derive views (sorting,
  filtering, aggregation) with `computed` from normalised state (`Map<id, Entity>` + ordered ids).
- **Huge lists:** always `@for (…; track item.id)`. Virtualise anything above ~200 rows. Use
  `@angular/cdk/scrolling` (add `@angular/cdk` when needed) or a dedicated fixed-row-height virtualiser.
  Use `content-visibility: auto` + `contain-intrinsic-size` for long non-virtualised sections.
- **Heavy computation off the main thread:** Web Workers
  (`new Worker(new URL('./x.worker', import.meta.url), { type: 'module' })`) for aggregation, order-book
  merging and indicator maths. Transfer `ArrayBuffer`s or use typed arrays. Keep the algorithms in
  `domain` libs (pure, tested), so they run in both worker and main thread.
- **Graphics:** use Canvas 2D (or WebGL for very dense series) instead of thousands of DOM/SVG nodes.
  Draw in `afterRenderEffect`/`requestAnimationFrame`, handle `devicePixelRatio`, redraw dirty regions
  only, and consider `OffscreenCanvas` in a worker. SVG is fine for low-cardinality, interactive overlays.
- **Avoid layout thrash.** Batch DOM reads before writes. Animate only `transform`/`opacity`. Use CSS
  containment on independent panels (`contain: content` / `content-visibility: auto`).
- **Defer what is not visible:** lazy routes, `@defer (on viewport)` for heavy panels, small initial
  bundle (budgets: 500 kB warning / 1 MB error initial; 4 kB / 8 kB per component style).
- **Accessibility under streaming:** announce aggregated changes through a throttled `aria-live="polite"`
  region, never per tick. Respect `prefers-reduced-motion` for flashing/animated price changes.

## Browser support policy

Evergreen Chromium, Firefox and Safari (CI e2e runs all three). Default to **Baseline Widely available**
features. **Newly available** features are allowed with feature detection (`@supports`, `'x' in obj`)
and graceful degradation. No polyfills without explicit approval. Before writing new UI/CSS/browser-API
code, use the **`modern-web-guidance`** skill (`.agents/skills/modern-web-guidance`) to retrieve current
best practices.

## Gotchas

- `npx nx test <p> -t x` does not work (`-t` is an Nx flag). Pass Vitest flags after `--`. Coverage
  thresholds apply to full runs, so use `-c no-coverage` for focused runs.
- With Vitest + Analog, `vi.mock` works, but prefer DI fakes (`{ provide: X, useValue: fake }`).
- On macOS, Playwright's Firefox fails ("Could not find profile folder") if system Firefox has
  never been launched. `playwright.config.mts` gives it an isolated temp home via
  `CFFIXED_USER_HOME`. Keep it, even if it works without on your machine.
- If `node -v` is not 24.24.x, the shell did not pick up `.nvmrc`: run `nvm use`.
- Playwright's `page.clock` does not reach Web Worker timers. Assert exact timing (pause generates
  nothing, no catch-up after resume) in unit tests with `vi.useFakeTimers()`; e2e tests assert what
  a user sees (values move, then freeze).
- The `.wasm` asset is not content-hashed, so the worker fetches it with `cache: 'no-cache'`. Keep
  that, or a deploy can pair new worker code with an old cached module.
- Reserve the line of an inline form error (`min-block-size: 1lh`). An error that appears on blur
  and pushes Apply down between mousedown and mouseup swallows the click (Firefox, WebKit).
- Never run `npx husky --version`. Husky 9 treats any argument as a hooks directory: it creates
  `./--version/_/` and repoints `core.hooksPath`. Use `npm ls husky` instead.

<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

## General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->
