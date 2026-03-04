#!/usr/bin/env npx tsx
/**
 * Runs the full test suite: unit tests + E2E tests.
 * E2E tests require INGEST_API_URL and CLICKHOUSE_URL (set in Docker).
 * If not set, E2E tests are skipped.
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

function run(cmd: string, args: string[], cwd = root): boolean {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: true,
  });
  return r.status === 0;
}

console.log('=== Running test suite ===\n');
if (!run('pnpm', ['-r', 'test'])) {
  console.error('\nTests failed');
  process.exit(1);
}

const hasE2E = process.env.INGEST_API_URL || process.env.CLICKHOUSE_URL;
if (!hasE2E) {
  console.log('\n(E2E tests skipped - set INGEST_API_URL and CLICKHOUSE_URL to run full pipeline tests)\n');
}

console.log('\n=== All tests passed ===\n');
