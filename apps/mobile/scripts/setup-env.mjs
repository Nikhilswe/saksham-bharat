// Creates .env.<flavor> from .env.example for each flavor that doesn't have one yet.
// Existing files are never overwritten.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FLAVORS = {
  dev: { LOG_LEVEL: 'debug' },
  staging: { LOG_LEVEL: 'info' },
  prod: { LOG_LEVEL: 'warn' },
};
const profile = process.argv.includes('--e2e') ? 'e2e' : 'default';
const template = readFileSync('.env.example', 'utf8');

for (const [flavor, overrides] of Object.entries(FLAVORS)) {
  const file = `.env.${flavor}`;
  if (existsSync(file)) {
    console.log(`skip   ${file} (exists)`);
    continue;
  }
  const values = { APP_ENV: flavor, MOCK_PROFILE: profile, ...overrides };
  const body = template.replace(/^(\w+)=.*$/gm, (line, key) =>
    key in values ? `${key}=${values[key]}` : line,
  );
  writeFileSync(file, body);
  console.log(`create ${file}`);
}
