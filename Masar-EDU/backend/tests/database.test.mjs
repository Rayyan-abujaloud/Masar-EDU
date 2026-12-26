import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseDatabaseConnection } from '../build/database/config.js';
import { createDatabaseHealth } from '../build/database/health.js';
import { readMigrations, pendingMigrations } from '../scripts/migration-plan.mjs';
const local = { NODE_ENV: 'test', DATABASE_MODE: 'local-test', DATABASE_URL: 'postgresql://masar_runtime:dummy@127.0.0.1:55432/masar_test' };
test('database disabled by default; local testing requires explicit sandbox configuration', () => {
  assert.equal(parseDatabaseConnection({}, 'runtime'), null);
  assert.equal(parseDatabaseConnection(local, 'runtime').ssl, false);
  for (const extra of [{ NODE_ENV: 'production' }, { DATABASE_URL: local.DATABASE_URL.replace('masar_runtime', 'postgres') }, { DATABASE_URL: local.DATABASE_URL.replace('55432', '5432') }, { DATABASE_URL: local.DATABASE_URL.replace('masar_test', 'postgres') }]) assert.throws(() => parseDatabaseConnection({ ...local, ...extra }, 'runtime'), /Invalid configuration:/);
});
test('Supabase role, host, port, database, TLS and query overrides fail closed without secrets', () => {
  const good = 'postgresql://masar_runtime.abcdefghijklmnopqrst:dummy@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres';
  for (const url of [good.replace('masar_runtime', 'postgres'), good.replace('5432', '6543'), good.replace('pooler.supabase.com', 'example.com'), good + '?sslmode=disable', 'not-url', good + '#x']) {
    assert.throws(() => parseDatabaseConnection({ DATABASE_MODE: 'supabase', DATABASE_URL: url }, 'runtime'), /^Error: Invalid configuration: DATABASE_URL$/);
  }
  assert.throws(() => parseDatabaseConnection({ DATABASE_MODE: 'supabase', DATABASE_URL: good }, 'runtime'), /^Error: Invalid configuration: DATABASE_CA_FILE$/);
});
test('migration history uses immutable ordered hashes; repeat is no-op, drift fails closed', async () => {
  const files = await readMigrations();
  assert.deepEqual(files.map(file => file.name), ['0001_catalog_foundation.sql', '0002_student_profiles.sql', '0003_student_profile_details.sql', '0004_student_learning_progress.sql']);
  for (const file of files) assert.match(file.checksum, /^[a-f0-9]{64}$/);
  assert.equal(pendingMigrations(files, []).length, 4);
  assert.deepEqual(pendingMigrations(files, files.slice(0, 1)), files.slice(1));
  assert.deepEqual(pendingMigrations(files, files.slice(0, 2)), files.slice(2));
  assert.deepEqual(pendingMigrations(files, files.slice(0, 3)), files.slice(3));
  assert.equal(pendingMigrations(files, files).length, 0);
  assert.throws(() => pendingMigrations(files, [{ ...files[0], checksum: 'wrong' }]), /mismatch/);
  assert.throws(() => pendingMigrations(files, [files[0], { ...files[1], checksum: 'wrong' }]), /mismatch/);
  assert.throws(() => pendingMigrations(files, [files[1]]), /mismatch/);
  assert.throws(() => pendingMigrations(files, [...files, files[0]]), /Unknown/);
});
test('migration newline normalization and sequence validation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'masar-migrations-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, '0001_initial.sql'); const url = pathToFileURL(dir + '/');
  await writeFile(path, 'SELECT 1;\r\n'); const first = await readMigrations(url);
  await writeFile(path, 'SELECT 1;\n'); assert.equal((await readMigrations(url))[0].checksum, first[0].checksum);
  await writeFile(join(dir, '0003_gap.sql'), 'SELECT 2;'); await assert.rejects(readMigrations(url), /sequence/);
});
test('health probe transitions, recovers and stops without exposing raw errors', async () => {
  let ok = false, calls = 0, disposed = 0;
  const health = createDatabaseHealth(async () => { calls++; if (!ok) throw new Error('secret'); return true; }, async () => { disposed++; }, 5);
  assert.equal(health.status(), 'checking'); health.start(); health.start();
  await delay(10); assert.equal(health.status(), 'unavailable');
  ok = true; await delay(20); assert.equal(health.status(), 'ready');
  await health.close(); await health.close(); const count = calls; await delay(20);
  assert.equal(calls, count); assert.equal(disposed, 1); assert.equal(health.status(), 'unavailable');
});
test('stale success is invalidated; closed probe cannot resurrect readiness', async () => {
  let time = 0; let resolve;
  const pending = new Promise(r => { resolve = r; });
  const health = createDatabaseHealth(() => pending, async () => {}, 15000, () => time);
  health.start(); resolve(true); await delay(0); assert.equal(health.status(), 'ready');
  time = 36000; assert.equal(health.status(), 'unavailable'); await health.close();
  let finish; const second = createDatabaseHealth(() => new Promise(r => { finish = r; }), async () => {});
  second.start(); await second.close(); finish(true); await delay(0); assert.equal(second.status(), 'unavailable');
});

test('academic contract normalizes optional values and rejects identity or coercion', async () => {
  const { parseAcademicPatch } = await import('../build/database/profile-details-contract.js');
  assert.deepEqual(parseAcademicPatch({
    university: ' جامعة ', bio: '', weeklyGoalMinutes: 0,
    academicYear: null, preferredLanguages: ['java', 'java', 'python'],
  }), { university: 'جامعة', bio: null, weeklyGoalMinutes: 0, academicYear: null, preferredLanguages: ['java', 'python'] });
  for (const value of [null, [], {}, { userId: 'other' }, { major: 4 }, { academicYear: '2' },
    { bio: 'bad\ntext' }, { preferredLanguages: [null] }, { weeklyGoalMinutes: 10081 }]) {
    assert.throws(() => parseAcademicPatch(value), /Invalid academic profile/);
  }
});
