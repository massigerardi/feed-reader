// The live evaluation only (npm run eval:live). Developer only, with your own keys.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['evals/**/*.eval.ts'],
    // One provider's full pass is many sequential requests.
    testTimeout: 3_600_000,
  },
});
