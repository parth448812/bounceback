// Pin fast-check's seed so property tests are reproducible on every machine and in CI.
// Explore other seeds locally with FC_SEED=<n> pnpm test (or FC_SEED=random).
import fc from 'fast-check';

const env = process.env.FC_SEED;
if (env !== 'random') fc.configureGlobal({ seed: env === undefined ? 20261205 : Number(env) });
