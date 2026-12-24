import { defineConfig } from 'vitest/config';
import type { TestProjectInlineConfiguration } from 'vitest/config';

/**
 * End-to-end suites: real browsers running the built extension. Use the npm scripts, which
 * build first:
 *   npm run e2e         fake YouTube, Chrome + Firefox        (projects fixture-*)
 *   npm run e2e:live    real YouTube, signed-in test account   (projects live-*)
 * One browser only: add `-- --project fixture-chrome` (or live-firefox, …).
 */
const project = (suite: 'fixture' | 'live', browser: 'chrome' | 'firefox'): TestProjectInlineConfiguration => ({
  test: {
    name: `${suite}-${browser}`,
    include: [`tests/e2e/${suite}/**/*.e2e.ts`],
    environment: 'node',
    env: { E2E_BROWSERS: browser },
    testTimeout: suite === 'live' ? 120_000 : 60_000,
    hookTimeout: 240_000, // the first run downloads Chrome for Testing / Firefox
    retry: suite === 'live' ? 1 : 0,
    // Each live browser has one signed-in profile, which can't be opened twice at once.
    fileParallelism: suite === 'fixture',
  },
});

export default defineConfig({
  test: {
    projects: [project('fixture', 'chrome'), project('fixture', 'firefox'), project('live', 'chrome'), project('live', 'firefox')],
  },
});
