---
applyTo: '**/*.rs'
description: 'Rust → Wasm market generator: C ABI, no dependencies, deterministic, invariant-tested'
---

# Rust (Wasm producer)

- **Crate:** `libs/market/producer-wasm` (Nx project `market-producer-wasm`, tags
  `type:wasm,scope:market`), edition 2024. Its `rust-toolchain.toml` pins the channel, the
  `wasm32-unknown-unknown` target, `rustfmt` and `clippy`; rustup installs them on first use.
- **Targets** (cached on the project's `rust` named input):
  - `npx nx build market-producer-wasm`: release `.wasm` →
    `dist/libs/market/producer-wasm/market-producer.wasm`. `web:build`, `web:serve` and
    `market-producer:test` depend on it.
  - `npx nx test market-producer-wasm`: `cargo test --locked` (native).
  - `npx nx lint market-producer-wasm`: `cargo fmt --check` + `cargo clippy --all-targets --locked -- -D warnings`.
- **C ABI, no wasm-bindgen.** Exports are `#[unsafe(no_mangle)] pub extern "C"` functions that take
  and return integers only: `abi_version`, `init`, `generate`, `buffer_ptr`. `generate` writes
  records of 7 little-endian `i32` into a reused buffer in linear memory; JS reads them through an
  `Int32Array` view (zero copy).
- **Changing an export, the record layout or its meaning is an ABI change.** Bump `ABI_VERSION`
  (`lib.rs`) and `SUPPORTED_ABI_VERSION` (`libs/market/producer/src/lib/wasm-generator.ts`)
  together, and keep `UpdateField` in `libs/market/domain/src/lib/market-update.ts` in the same
  field order (its spec pins it).
- **No crates.** No `rand`/`getrandom` (they need extra setup on `wasm32-unknown-unknown`) and no
  `wasm-bindgen`. Randomness is the in-crate SplitMix64, seeded from JS, so output is
  deterministic per seed.
- **State:** one `Generator` per module instance in a `thread_local!` `RefCell<Option<Generator>>`.
  `init` replaces it (and clears it on invalid input); terminating the worker frees it. Reserve the
  output buffer's full capacity up front so its address stays stable across batches.
- **Don't panic across the ABI.** Release builds use `panic = "abort"`, so a panic becomes a trap
  that JS reports as `generator-failed`. Validate inputs and return a status or a count; clamp
  instead of asserting; no `unwrap` on values that come from JS.
- **Model invariants** (keep them true and tested): prices are positive integer cents within
  `MIN_BID_CENTS..=MAX_BID_CENTS` (+ spread); spread ≥ 1 cent so bid < ask; trade price ∈ {bid,
  ask}; trade quantity ≥ 1; book quantities ≥ 0; each bid moves at most `max_step` from its previous
  value; instruments are picked per update (repeats allowed).
- **Tests** live in `#[cfg(test)] mod tests` next to the code, named as sentences
  (`prices_evolve_in_bounded_steps_across_batches`). Cover exact batch sizes, invariants over many
  seeded batches, bounded steps and state continuity across calls, determinism per seed, and
  reset. Anything visible through the ABI is also covered by the Vitest contract test on the
  compiled module (`libs/market/producer/src/lib/wasm-generator.spec.ts`).
- **Size:** the release profile (`opt-level = "s"`, LTO, `codegen-units = 1`, `panic = "abort"`,
  `strip`) keeps the module around 20 KB. Avoid `format!`/`Debug` formatting outside tests; it pulls
  in the formatting machinery.
