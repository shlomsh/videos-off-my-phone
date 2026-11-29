import { defineConfig } from 'vitest/config';

// Two fast layers: unit tests in Node, page and dialog tests in jsdom. Chromium scenes are not here.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.mjs'], environment: 'node' } },
      { test: { name: 'dom', include: ['test/dom/**/*.test.mjs'], environment: 'jsdom', setupFiles: ['test/support/dom-setup.mjs'] } },
    ],
  },
});
