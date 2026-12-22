import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
  test: {
    projects: [
      { extends: true, test: { name: 'server', environment: 'node', include: ['test/**/*.test.ts'] } },
      {
        extends: true,
        test: { name: 'browser', environment: 'jsdom', include: ['test/**/*.test.tsx'], setupFiles: ['test/setup-dom.ts'] },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      // shadcn/ui code, generated types, and pages that only put components together.
      exclude: ['src/components/ui/**', 'src/lib/api/generated/**', 'src/app/**/{page,layout,error,not-found}.tsx'],
      thresholds: { lines: 70 },
    },
  },
});
