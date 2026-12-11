# TradeWeb

Angular 22 + Nx 24 monorepo for a UI-heavy, real-time trading front end: streaming data, dense
graphics and very large lists.

- **Zoneless, signal-first Angular** (standalone, OnPush by default, native control flow)
- **Domain-driven Nx libraries** with enforced boundaries and a thin application shell
- **Strict quality gates**: typed ESLint, `ngc` template typecheck, Vitest coverage thresholds,
  bundle budgets, Playwright e2e on Chromium, Firefox and WebKit with axe accessibility checks

## Prerequisites

- Node **24.24.0** (`nvm use` reads `.nvmrc`; `engine-strict` rejects other versions)
- npm 11 (bundled with Node 24)

```sh
nvm use
npm ci
npx playwright install   # browsers for e2e (once)
```

## Everyday commands

| Command              | What it does                                                        |
| -------------------- | ------------------------------------------------------------------- |
| `npm start`          | Dev server on http://localhost:4200                                 |
| `npm test`           | Unit tests (Vitest) with coverage for all projects                  |
| `npm run lint`       | ESLint (type-aware, `--max-warnings=0`)                             |
| `npm run typecheck`  | `ngc`/`tsc` type checking, including templates and specs            |
| `npm run build`      | Production builds (with budgets)                                    |
| `npm run e2e`        | Playwright e2e (Chromium locally)                                   |
| `npm run e2e:all`    | Playwright e2e on Chromium, Firefox and WebKit                      |
| `npm run affected`   | All checks for projects affected by your changes                    |
| `npm run format`     | Prettier via `nx format:write`                                      |
| **`npm run verify`** | **Full gate: format check + lint + typecheck + test + build + e2e** |

Per project: `npx nx <target> <project>`, e.g. `npx nx test web`. Explore the workspace with
`npx nx graph` or `npx nx show project web --web`.

## Architecture

```
apps/web          thin shell: bootstrap, providers, lazy routes, global styles
apps/web-e2e      Playwright e2e
libs/<scope>/     domain · data-access · feature-* · ui        (scope = bounded context)
libs/shared/      design-system · ui · util-*
tools/            local Nx plugins (e.g. inferred `typecheck` target)
```

Dependencies flow `app → feature → ui / data-access → domain → util`. `domain`, `util` and
`design-system` are framework-agnostic TypeScript. Rules are enforced by
`@nx/enforce-module-boundaries` via `type:*` and `scope:*` tags (see `eslint.config.mjs`). Libraries
are non-buildable and imported from source through `@tradeweb/*` path aliases.

## Quality gates

| Gate        | Where                                  | Policy                                                                         |
| ----------- | -------------------------------------- | ------------------------------------------------------------------------------ |
| Formatting  | Prettier, `.editorconfig`              | `nx format:check` in CI. Pre-commit formats staged files                       |
| Lint        | `eslint.config.mjs`                    | strict type-checked TS, Angular, template a11y, Vitest, boundaries; 0 warnings |
| Types       | `tsconfig.base.json`, Angular compiler | `strict`, `strictTemplates`, `noUncheckedIndexedAccess`, …                     |
| Unit tests  | Vitest 5 + Analog (jsdom, zoneless)    | coverage ≥ 85% statements, 80% branches, 85% functions, 85% lines per project  |
| Bundle size | `apps/web/project.json`                | initial ≤ 500 kB (warn) / 1 MB (error); component CSS ≤ 4 / 8 kB               |
| E2E         | Playwright + `@axe-core/playwright`    | WCAG 2.2 AA, fails on console errors/uncaught exceptions                       |
| CI          | `.github/workflows/ci.yml`             | `nx affected` for lint, typecheck, test, build, e2e on 3 browsers              |

## AI-assisted development

Agent instructions are versioned with the code:

- `AGENTS.md`: canonical guide (working agreement, commands, architecture, performance playbook)
- `CLAUDE.md`, `.github/copilot-instructions.md`: pointers to `AGENTS.md`
- `.github/instructions/*.instructions.md`: path-scoped rules (Angular, unit tests, e2e, styles)
- `.agents/skills`, `.github/skills`: Nx and modern-web-guidance skills
- `.mcp.json`, `.vscode/mcp.json`, `.codex/config.toml`: Nx MCP server (`npx nx mcp`)
