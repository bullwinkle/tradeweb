//! Per-instrument price model and batch generation.
//!
//! Every update is one trade plus the instrument's current top of book. State that must evolve
//! (the bid) is kept per instrument between calls; everything else is drawn fresh per update.
//! All prices are integer cents.

use crate::rng::SplitMix64;

pub const MAX_INSTRUMENTS: u32 = 50;
pub const MAX_BATCH_SIZE: u32 = 1_000;
/// `i32` fields per record: instrument, price, trade qty, bid, ask, bid qty, ask qty.
pub const FIELDS_PER_RECORD: usize = 7;

pub const MIN_BID_CENTS: i32 = 100;
pub const MAX_BID_CENTS: i32 = 9_990_000;
pub const MAX_TRADE_QTY: i32 = 500;
pub const MAX_BOOK_QTY: i32 = 2_000;
const INITIAL_BID_CENTS: (i32, i32) = (2_000, 50_000);
/// Each step moves the bid by at most 1/1000 of its value (at least one cent).
const STEP_DIVISOR: i32 = 1_000;
/// The spread is 1 cent plus up to 1/2500 of the bid.
const SPREAD_DIVISOR: i32 = 2_500;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Update {
    pub instrument: u32,
    pub price_cents: i32,
    pub trade_qty: i32,
    pub bid_cents: i32,
    pub ask_cents: i32,
    pub bid_qty: i32,
    pub ask_qty: i32,
}

impl Update {
    fn write_to(self, out: &mut Vec<i32>) {
        out.extend_from_slice(&[
            self.instrument as i32,
            self.price_cents,
            self.trade_qty,
            self.bid_cents,
            self.ask_cents,
            self.bid_qty,
            self.ask_qty,
        ]);
    }
}

/// Largest bid move allowed from `bid_cents` in one update.
pub fn max_step(bid_cents: i32) -> i32 {
    (bid_cents / STEP_DIVISOR).max(1)
}

pub struct Generator {
    rng: SplitMix64,
    bids: Vec<i32>,
    /// Output records. Capacity is reserved up front, so its address never changes.
    buffer: Vec<i32>,
}

impl Generator {
    /// Returns `None` when `instrument_count` is outside `1..=MAX_INSTRUMENTS`.
    pub fn new(instrument_count: u32, seed: u32) -> Option<Self> {
        if !(1..=MAX_INSTRUMENTS).contains(&instrument_count) {
            return None;
        }
        let mut rng = SplitMix64::new(u64::from(seed));
        let bids = (0..instrument_count)
            .map(|_| rng.between(INITIAL_BID_CENTS.0, INITIAL_BID_CENTS.1))
            .collect();
        let buffer = Vec::with_capacity(MAX_BATCH_SIZE as usize * FIELDS_PER_RECORD);
        Some(Self { rng, bids, buffer })
    }

    /// Generates `min(batch_size, MAX_BATCH_SIZE)` updates into the output buffer and returns
    /// how many were written.
    pub fn generate(&mut self, batch_size: u32) -> u32 {
        let count = batch_size.min(MAX_BATCH_SIZE);
        self.buffer.clear();
        for _ in 0..count {
            let update = self.next_update();
            update.write_to(&mut self.buffer);
        }
        count
    }

    pub fn records(&self) -> &[i32] {
        &self.buffer
    }

    pub fn buffer_ptr(&self) -> *const i32 {
        self.buffer.as_ptr()
    }

    fn next_update(&mut self) -> Update {
        let instrument = self.rng.below(self.bids.len() as u32);
        let slot = instrument as usize;

        let previous = self.bids[slot];
        let step = max_step(previous);
        let bid_cents =
            (previous + self.rng.between(-step, step)).clamp(MIN_BID_CENTS, MAX_BID_CENTS);
        self.bids[slot] = bid_cents;

        let spread = 1 + self.rng.between(0, bid_cents / SPREAD_DIVISOR);
        let ask_cents = bid_cents + spread;
        let price_cents = if self.rng.coin() {
            bid_cents
        } else {
            ask_cents
        };

        Update {
            instrument,
            price_cents,
            trade_qty: self.rng.between(1, MAX_TRADE_QTY),
            bid_cents,
            ask_cents,
            bid_qty: self.rng.between(0, MAX_BOOK_QTY),
            ask_qty: self.rng.between(0, MAX_BOOK_QTY),
        }
    }
}

/// Decodes the output buffer back into updates (tests and debugging).
pub fn decode(records: &[i32]) -> impl Iterator<Item = Update> + '_ {
    records.chunks_exact(FIELDS_PER_RECORD).map(|r| Update {
        instrument: r[0] as u32,
        price_cents: r[1],
        trade_qty: r[2],
        bid_cents: r[3],
        ask_cents: r[4],
        bid_qty: r[5],
        ask_qty: r[6],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn batch(generator: &mut Generator, size: u32) -> Vec<Update> {
        generator.generate(size);
        decode(generator.records()).collect()
    }

    #[test]
    fn rejects_instrument_counts_outside_1_to_50() {
        assert!(Generator::new(0, 1).is_none());
        assert!(Generator::new(1, 1).is_some());
        assert!(Generator::new(50, 1).is_some());
        assert!(Generator::new(51, 1).is_none());
    }

    #[test]
    fn generates_exactly_the_requested_batch_size() {
        let mut generator = Generator::new(5, 1).unwrap();
        for size in [0, 1, 2, 100, 999, 1_000] {
            assert_eq!(generator.generate(size), size);
            assert_eq!(generator.records().len(), size as usize * FIELDS_PER_RECORD);
        }
    }

    #[test]
    fn caps_oversized_batches_at_the_maximum() {
        let mut generator = Generator::new(5, 1).unwrap();
        assert_eq!(generator.generate(1_001), MAX_BATCH_SIZE);
        assert_eq!(generator.generate(u32::MAX), MAX_BATCH_SIZE);
    }

    #[test]
    fn keeps_the_buffer_address_stable_across_batches() {
        let mut generator = Generator::new(3, 1).unwrap();
        let before = generator.buffer_ptr();
        generator.generate(MAX_BATCH_SIZE);
        generator.generate(1);
        assert_eq!(generator.buffer_ptr(), before);
    }

    #[test]
    fn every_update_satisfies_the_market_invariants() {
        for seed in 0..20 {
            for instruments in [1, 2, 5, 50] {
                let mut generator = Generator::new(instruments, seed).unwrap();
                for _ in 0..50 {
                    for u in batch(&mut generator, MAX_BATCH_SIZE) {
                        assert!(u.instrument < instruments);
                        assert!(u.bid_cents >= MIN_BID_CENTS, "{u:?}");
                        assert!(u.bid_cents < u.ask_cents, "{u:?}");
                        assert!(u.price_cents == u.bid_cents || u.price_cents == u.ask_cents);
                        assert!((1..=MAX_TRADE_QTY).contains(&u.trade_qty), "{u:?}");
                        assert!((0..=MAX_BOOK_QTY).contains(&u.bid_qty), "{u:?}");
                        assert!((0..=MAX_BOOK_QTY).contains(&u.ask_qty), "{u:?}");
                    }
                }
            }
        }
    }

    #[test]
    fn prices_evolve_in_bounded_steps_across_batches() {
        let mut generator = Generator::new(4, 99).unwrap();
        let mut last_bid: [Option<i32>; 4] = [None; 4];
        for _ in 0..200 {
            for u in batch(&mut generator, 250) {
                let slot = u.instrument as usize;
                if let Some(previous) = last_bid[slot] {
                    assert!(
                        (u.bid_cents - previous).abs() <= max_step(previous),
                        "{u:?}"
                    );
                }
                last_bid[slot] = Some(u.bid_cents);
            }
        }
        assert!(last_bid.iter().all(Option::is_some));
    }

    #[test]
    fn prices_actually_move() {
        let mut generator = Generator::new(1, 3).unwrap();
        let bids: Vec<i32> = batch(&mut generator, MAX_BATCH_SIZE)
            .iter()
            .map(|u| u.bid_cents)
            .collect();
        assert!(bids.windows(2).any(|w| w[0] != w[1]));
    }

    #[test]
    fn instruments_repeat_within_a_batch_and_all_get_picked() {
        let mut generator = Generator::new(5, 11).unwrap();
        let mut hits = [0_u32; 5];
        for u in batch(&mut generator, 100) {
            hits[u.instrument as usize] += 1;
        }
        assert!(hits.iter().all(|&count| count > 0));
        assert!(hits.iter().any(|&count| count > 1));
    }

    #[test]
    fn is_deterministic_per_seed() {
        let mut a = Generator::new(10, 1234).unwrap();
        let mut b = Generator::new(10, 1234).unwrap();
        let mut c = Generator::new(10, 1235).unwrap();
        let (first_a, first_b, first_c) =
            (batch(&mut a, 500), batch(&mut b, 500), batch(&mut c, 500));
        assert_eq!(first_a, first_b);
        assert_ne!(first_a, first_c);
    }

    #[test]
    fn a_new_generator_with_the_same_seed_restarts_the_sequence() {
        let mut generator = Generator::new(3, 5).unwrap();
        let first = batch(&mut generator, 100);
        let second = batch(&mut generator, 100);
        assert_ne!(first, second, "state carries over between calls");

        let mut restarted = Generator::new(3, 5).unwrap();
        assert_eq!(batch(&mut restarted, 100), first);
    }

    #[test]
    fn clamps_the_bid_at_the_floor() {
        let mut generator = Generator::new(1, 8).unwrap();
        generator.bids[0] = MIN_BID_CENTS;
        for u in batch(&mut generator, MAX_BATCH_SIZE) {
            assert!(u.bid_cents >= MIN_BID_CENTS);
            assert!(u.price_cents > 0);
        }
    }

    #[test]
    fn clamps_the_bid_at_the_ceiling() {
        let mut generator = Generator::new(1, 8).unwrap();
        generator.bids[0] = MAX_BID_CENTS;
        for u in batch(&mut generator, MAX_BATCH_SIZE) {
            assert!(u.bid_cents <= MAX_BID_CENTS);
            assert!(u.ask_cents <= MAX_BID_CENTS + 1 + MAX_BID_CENTS / SPREAD_DIVISOR);
        }
    }
}
