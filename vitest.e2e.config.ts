import { defineConfig } from 'vitest/config';

// End-to-end tests drive a real browser against the bundled demo site.
// Run with: npm run test:e2e   (needs `npx playwright install chromium`)
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});
