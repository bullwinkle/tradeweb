//! Simulated market-update producer exposed to JavaScript through a minimal C ABI.
//!
//! No wasm-bindgen: JS calls these exports directly and reads the output records straight out of
//! linear memory through an `Int32Array` view (zero copy). See `docs/architecture.md` § 7.
//!
//! Each Web Worker instantiates its own module, so the module-level generator below *is* the
//! producer's state. `init` replaces it (dropping the old one); terminating the worker frees it.

mod generator;
mod rng;

pub use generator::{
    FIELDS_PER_RECORD, Generator, MAX_BATCH_SIZE, MAX_BID_CENTS, MAX_BOOK_QTY, MAX_INSTRUMENTS,
    MAX_TRADE_QTY, MIN_BID_CENTS, Update, decode, max_step,
};

use std::cell::RefCell;

/// Bump on any breaking change to the exports or the record layout.
pub const ABI_VERSION: u32 = 1;

pub const INIT_OK: u32 = 0;
pub const INIT_INVALID_INSTRUMENT_COUNT: u32 = 1;

thread_local! {
    static GENERATOR: RefCell<Option<Generator>> = const { RefCell::new(None) };
}

#[unsafe(no_mangle)]
pub extern "C" fn abi_version() -> u32 {
    ABI_VERSION
}

/// (Re)creates the generator: fresh per-instrument state seeded from `seed`.
/// Returns `INIT_OK`, or `INIT_INVALID_INSTRUMENT_COUNT` (previous state is then cleared).
#[unsafe(no_mangle)]
pub extern "C" fn init(instrument_count: u32, seed: u32) -> u32 {
    let generator = Generator::new(instrument_count, seed);
    let status = if generator.is_some() {
        INIT_OK
    } else {
        INIT_INVALID_INSTRUMENT_COUNT
    };
    GENERATOR.with_borrow_mut(|slot| *slot = generator);
    status
}

/// Writes `min(batch_size, MAX_BATCH_SIZE)` records into the output buffer and returns the count.
/// Returns 0 before a successful `init`.
#[unsafe(no_mangle)]
pub extern "C" fn generate(batch_size: u32) -> u32 {
    GENERATOR.with_borrow_mut(|slot| slot.as_mut().map_or(0, |g| g.generate(batch_size)))
}

/// Address of the output buffer in linear memory. Stable until the next `init`; null before it.
#[unsafe(no_mangle)]
pub extern "C" fn buffer_ptr() -> *const i32 {
    GENERATOR.with_borrow(|slot| {
        slot.as_ref()
            .map_or(std::ptr::null(), Generator::buffer_ptr)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // Each test runs on its own thread, so each gets its own thread-local generator.

    #[test]
    fn generates_nothing_before_init() {
        assert_eq!(generate(10), 0);
        assert!(buffer_ptr().is_null());
    }

    #[test]
    fn init_rejects_invalid_instrument_counts_and_clears_state() {
        assert_eq!(init(5, 1), INIT_OK);
        assert_eq!(init(0, 1), INIT_INVALID_INSTRUMENT_COUNT);
        assert_eq!(generate(10), 0);
        assert_eq!(init(51, 1), INIT_INVALID_INSTRUMENT_COUNT);
    }

    #[test]
    fn generate_returns_the_record_count_written_at_buffer_ptr() {
        assert_eq!(init(5, 42), INIT_OK);
        assert_eq!(generate(100), 100);
        assert!(!buffer_ptr().is_null());
    }

    #[test]
    fn init_resets_the_sequence_for_the_same_seed() {
        let snapshot = || GENERATOR.with_borrow(|slot| slot.as_ref().unwrap().records().to_vec());
        init(3, 7);
        generate(50);
        let first = snapshot();
        generate(50);
        init(3, 7);
        generate(50);
        assert_eq!(snapshot(), first);
    }

    #[test]
    fn reports_the_abi_version() {
        assert_eq!(abi_version(), ABI_VERSION);
    }
}
