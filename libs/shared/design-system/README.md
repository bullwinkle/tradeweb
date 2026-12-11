# shared-design-system

Framework-free design tokens (`type:design-system`, `scope:shared`).

- `src/tokens.css`: `--tw-*` custom properties in two tiers, primitive (`--tw-color-blue-50`) and
  semantic (`--tw-surface-0`, `--tw-text-muted`, `--tw-accent`, …). Light and dark themes via
  `light-dark()`.
- The app imports the file once, into the `tokens` cascade layer (`apps/web/src/styles.css`).
- Components use semantic tokens only.
