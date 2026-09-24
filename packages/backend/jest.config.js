/** Jest = JUnit/pytest equivalent for this TypeScript backend. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/Whitebox'],
  testMatch: ['**/*.test.ts'],
  setupFiles: ['<rootDir>/tests/Whitebox/register-env.js'],
  testTimeout: 45000,
  verbose: true,
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        diagnostics: false,
        tsconfig: {
          target: 'ES2020',
          module: 'commonjs',
          moduleResolution: 'node',
          esModuleInterop: true,
          strict: false,
          skipLibCheck: true,
        },
      },
    ],
  },
  collectCoverageFrom: [
    'src/utils/**/*.ts',
    'src/middleware/**/*.ts',
    'src/services/**/*.ts',
    'src/config/**/*.ts',
    'src/routes/**/*.ts',
    '!src/scripts/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'text-summary', 'lcov', 'html'],
};
