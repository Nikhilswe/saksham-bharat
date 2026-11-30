/**
 * ESLint resolves its flat config from the working directory, so each workspace
 * package lints its own files from its own folder.
 * @type {import('lint-staged').Configuration}
 */
const path = require('node:path');

const PACKAGES = ['apps/mobile', 'packages/contracts'];

const eslintIn = dir => files => {
  const rel = files.map(f => path.relative(path.resolve(dir), f));
  return `pnpm --dir ${dir} exec eslint --max-warnings 0 --no-warn-ignored --fix ${rel.join(' ')}`;
};

module.exports = {
  ...Object.fromEntries(
    PACKAGES.map(dir => [`${dir}/**/*.{ts,tsx,js,mjs,cjs}`, eslintIn(dir)]),
  ),
  '*.{ts,tsx,js,mjs,cjs,json,md,yml,yaml}': ['prettier --write --ignore-unknown'],
};
