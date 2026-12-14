// Two projects: fast unit tests (src/**/*.spec.ts) and integration tests that start a
// real PostgreSQL with Testcontainers (test/**/*.int-spec.ts; needs Docker).
// NestJS 12 is ESM-only: the scripts run Jest with NODE_OPTIONS=--experimental-vm-modules so
// Jest's CommonJS runtime can require() it (Node >= 24.9).
// `pnpm test:cov` runs both and enforces the 70% coverage gate from ROADMAP Phase 2.
const transform = { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] };

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    { displayName: 'unit', testEnvironment: 'node', transform, testMatch: ['<rootDir>/src/**/*.spec.ts'] },
    {
      displayName: 'integration',
      testEnvironment: 'node',
      transform,
      // Timeout: set with jest.setTimeout() in the spec (not honoured per project).
      testMatch: ['<rootDir>/test/**/*.int-spec.ts'],
    },
  ],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.spec.ts', '!src/generated/**', '!src/main.ts', '!src/seed/seed.cli.ts'],
  coverageReporters: ['text-summary', 'text', 'lcov'],
  coverageThreshold: { global: { lines: 70, statements: 70, functions: 70, branches: 60 } },
};
