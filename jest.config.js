// jest.config.js
const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-node',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // See tests/__mocks__/uuid.js — uuid's real "node" export condition is
    // ESM-only and next/jest's transform config can't be overridden to parse
    // it (transformIgnorePatterns alone did not work here).
    '^uuid$': '<rootDir>/tests/__mocks__/uuid.js',
    // marked's "node" export is ESM-only too; its UMD build is CommonJS-loadable.
    '^marked$': '<rootDir>/node_modules/marked/lib/marked.umd.js',
  },
  testMatch: [
    '**/tests/**/*.test.ts',
    '**/tests/**/*.test.tsx',
  ],
  collectCoverageFrom: [
    'lib/**/*.{js,jsx,ts,tsx}',
    'app/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
  ],
  moduleDirectories: ['node_modules', '<rootDir>/'],
  // .claude/worktrees holds detached checkouts of other branches and sibling
  // repos. Their tests are not this tree's tests, and running them locally
  // produces failures CI never sees, since CI checks out clean.
  testPathIgnorePatterns: ['/node_modules/', '/.next/', '/.claude/'],
  transformIgnorePatterns: [
    '/node_modules/',
    '^.+\\.module\\.(css|sass|scss)$',
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig)
