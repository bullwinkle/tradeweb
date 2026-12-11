# Copilot instructions

**Read [`AGENTS.md`](../AGENTS.md) first.** It is the single source of truth for this repository:
context, working agreement, commands, Definition of Done, architecture, performance playbook and gotchas.
Path-specific rules are in [`.github/instructions/`](instructions/) and apply automatically by `applyTo`.

Non-negotiables:

- Analyse → design → scaffold with Nx generators → implement in small vertical slices.
- All logic lives in libraries. `apps/web` stays thin (bootstrap, providers, routes, global styles).
- Respect module boundaries (`type:*` / `scope:*` tags). `domain`, `util` and `design-system` are framework-free.
- Zoneless + OnPush + signals. No `any`, no non-null `!`, no `ngClass`/`ngStyle`/structural directives.
- Every change ends with **`npm run verify`** green. Never weaken a lint rule, coverage threshold or budget to pass.
