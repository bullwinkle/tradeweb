//! SplitMix64 pseudo-random number generator (Steele, Lea & Flood, 2014).
//!
//! One 64-bit state, one addition and an avalanche mix per draw. It passes BigCrush, is trivially
//! seedable and needs no dependency (`rand`/`getrandom` require extra setup on
//! `wasm32-unknown-unknown`). Not cryptographic, which a market simulator doesn't need.

#[derive(Clone, Debug)]
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    pub const fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Uniform integer in `0..n`, using Lemire's multiply-shift on the high 32 bits.
    /// The bias is at most `n / 2^32`, irrelevant for a simulator. Returns 0 when `n == 0`.
    pub fn below(&mut self, n: u32) -> u32 {
        let high = self.next_u64() >> 32;
        ((high * u64::from(n)) >> 32) as u32
    }

    /// Uniform integer in `lo..=hi`. Requires `lo <= hi`.
    pub fn between(&mut self, lo: i32, hi: i32) -> i32 {
        debug_assert!(lo <= hi);
        let span = hi.abs_diff(lo) + 1;
        lo + self.below(span) as i32
    }

    pub fn coin(&mut self) -> bool {
        self.next_u64() >> 63 == 1
    }
}

#[cfg(test)]
mod tests {
    use super::SplitMix64;

    #[test]
    fn is_deterministic_per_seed() {
        let mut a = SplitMix64::new(42);
        let mut b = SplitMix64::new(42);
        let mut c = SplitMix64::new(43);
        let first_a: Vec<u64> = (0..8).map(|_| a.next_u64()).collect();
        let first_b: Vec<u64> = (0..8).map(|_| b.next_u64()).collect();
        let first_c: Vec<u64> = (0..8).map(|_| c.next_u64()).collect();
        assert_eq!(first_a, first_b);
        assert_ne!(first_a, first_c);
    }

    #[test]
    fn between_covers_the_inclusive_range_and_nothing_else() {
        let mut rng = SplitMix64::new(7);
        let mut seen = [false; 7];
        for _ in 0..10_000 {
            let value = rng.between(-3, 3);
            assert!((-3..=3).contains(&value));
            seen[(value + 3) as usize] = true;
        }
        assert!(seen.iter().all(|&hit| hit));
    }

    #[test]
    fn between_handles_a_single_value_range() {
        let mut rng = SplitMix64::new(1);
        assert!((0..100).all(|_| rng.between(5, 5) == 5));
    }

    #[test]
    fn coin_lands_on_both_sides() {
        let mut rng = SplitMix64::new(9);
        let heads = (0..10_000).filter(|_| rng.coin()).count();
        assert!((4_500..5_500).contains(&heads), "heads = {heads}");
    }
}
