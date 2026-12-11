import { connectProducer } from './connect-producer';
import { loadMarketGenerator } from './load-market-generator';

// Worker entry point; all logic lives in `ProducerEngine`. The app copies the .wasm to
// `wasm/market-producer.wasm` and the builder emits worker scripts at the output root, so the
// module URL is resolved against this script (which also honours a sub-path base href).
connectProducer(
  self,
  loadMarketGenerator(new URL('wasm/market-producer.wasm', self.location.href)),
);
