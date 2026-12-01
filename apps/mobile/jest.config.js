const fs = require('node:fs');
const path = require('node:path');

const GATE = { lines: 80, branches: 80, functions: 80, statements: 80 };

/**
 * ADR 0008: hard coverage gate on pure logic (src/domain, src/features/<name>/model).
 * Jest fails on a threshold path with no files, so gate only the folders that exist;
 * each new feature model is picked up automatically.
 */
function gatedPaths() {
  const featuresDir = path.join(__dirname, 'src/features');
  const features = fs.existsSync(featuresDir) ? fs.readdirSync(featuresDir) : [];
  return ['src/domain', ...features.map(name => `src/features/${name}/model`)].filter(
    dir => fs.existsSync(path.join(__dirname, dir)),
  );
}

/** @type {import('jest').Config} */
module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Resolves Reanimated/worklets to their JS implementations under Jest.
  resolver: 'react-native-reanimated/jest/resolver',
  // RN libraries ship untranspiled ESM; transform react-native, react-native-* and @react-native*.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native(-[a-z-]+)?|@react-native(-community)?|@react-navigation|@shopify/flash-list|nitro-core|uuid|@noble/hashes)/)',
  ],
  testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/**/index.ts'],
  coverageThreshold: Object.fromEntries(gatedPaths().map(dir => [`./${dir}/`, GATE])),
  coverageReporters: ['text-summary', 'lcov'],
};
