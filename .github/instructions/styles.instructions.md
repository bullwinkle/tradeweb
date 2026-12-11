---
applyTo: '**/*.css'
description: 'Modern CSS conventions: tokens, cascade layers, containment, accessibility'
---

# Styles

- **Design tokens only.** Colours, spacing, radii, typography, z-index, durations and easings come from
  CSS custom properties (`--tw-*`) defined by the design-system library. No literal non-trivial values
  in component CSS (`0`, `transparent`, `100%` are fine).
- Token tiers: primitive (`--tw-color-blue-60`) → semantic (`--tw-color-positive`, `--tw-surface-1`) →
  component (`--tw-price-cell-flash-bg`). Components consume semantic or component tokens only.
- Global cascade order is declared once in `apps/web/src/styles.css`:
  `@layer reset, tokens, base, components, utilities;`. Global styles go into a layer. Component styles
  are emulated-encapsulated (no `::ng-deep`, no global selectors).
- Use `:host` for the component box (`display`, containment). Keep component styles small: budgets are
  4 kB (warning) / 8 kB (error) per component.
- No BEM. Use encapsulation + `:where()`, `:is()`, `:has()` and native nesting. No global `*` resets.
- Logical properties (`margin-inline`, `padding-block`, `inset-inline-start`) unless the value must not
  flip in RTL.
- Theming: `color-scheme: light dark` + `light-dark()` in semantic tokens. Support
  `forced-colors: active`.
- Numbers: `font-variant-numeric: tabular-nums` for prices, sizes and P&L columns.
- Layout: grid/flex. Use container queries (`container-type: inline-size`) for component
  responsiveness, media queries only for page-level layout.
- Performance: animate only `transform`/`opacity`. Contain independent panels (`contain: content`).
  Use `content-visibility: auto` + `contain-intrinsic-size` for long off-screen sections (not above
  the fold). Avoid properties that trigger layout on hot paths.
- Motion: wrap non-essential animation (e.g. price flash) in `@media (prefers-reduced-motion: no-preference)`.
- Focus: visible `:focus-visible` styles. Never remove outlines without a replacement.
