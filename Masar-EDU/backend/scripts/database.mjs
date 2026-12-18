import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';
import { parseDatabaseConnection } from '../build/database/config.js';
import { openDatabase } from '../build/database/connection.js';

import { readMigrations, pendingMigrations } from './migration-plan.mjs';
const runtimeEnv = new URL('../.env.runtime', import.meta.url);
const role = 'masar_runtime';

export async function applyMigrations(client, files) {
  return client.begin(async tx => {
    // All changes and history are transactional; prevent parallel migration runs.
    await tx`select pg_advisory_xact_lock(526, 215)`;
    await tx`create schema if not exists masar_migrations`;
    await tx`revoke all on schema masar_migrations from public`;
    await tx`create table if not exists masar_migrations.history (name text primary key, checksum text not null, applied_at timestamptz not null default now())`;
    await tx`revoke all on masar_migrations.history from public`;
    const applied = await tx`select name, checksum from masar_migrations.history order by name`;
    const pending = pendingMigrations(files, applied);
    for (const file of pending) {
      // Trusted, reviewed repository SQL only, never supplied by API requests.
      await tx.unsafe(file.content).simple();
      await tx`insert into masar_migrations.history(name, checksum) values (${file.name}, ${file.checksum})`;
    }
    return pending.length;
  });
}
export async function provisionRuntime(client, adminConfig, destination = runtimeEnv, caFile = process.env.DATABASE_CA_FILE, mode = process.env.DATABASE_MODE) {
  // Exclusive create: do not silently rotate a shared password or overwrite secrets.
  // Keep the newly reserved file on an uncertain SQL outcome, for operator reconciliation.
  const password = randomBytes(32).toString('hex');
  const runtime = new URL(adminConfig.url);
  runtime.username = runtime.username.replace(/^postgres(?=\.|$)/, role);
  runtime.password = password;
  const body = `DATABASE_MODE=${mode}\nDATABASE_URL="${runtime.href}"\n${caFile ? `DATABASE_CA_FILE=${JSON.stringify(caFile.replace(/\\/g, '/'))}\n` : ''}`;
  // Reserve file first. No existing runtime file can be overwritten.
  await writeFile(destination, body, { flag: 'wx', mode: 0o600 });
  await client.begin(async tx => {
      const [found] = await tx`select rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolreplication, rolinherit from pg_roles where rolname = ${role}`;
      if (!found || found.rolcanlogin || found.rolsuper || found.rolcreaterole || found.rolcreatedb || found.rolbypassrls || found.rolreplication || found.rolinherit) throw new Error('Unexpected runtime role state');
      // PostgreSQL utility statements do not accept password bind parameters.
      // The password is generated here from hex only, not external input.
      await tx.unsafe(`alter role masar_runtime login password '${password}'`);
  });
}

export async function run(command) {
  const env = parseEnv(await readFile(new URL('../.env.migration', import.meta.url), 'utf8'));
  const config = parseDatabaseConnection(env, 'migration');
  if (!config) throw new Error('Missing migration configuration');
  const client = openDatabase(config, true);
  try {
    if (command === 'migrate') {
      const count = await applyMigrations(client, await readMigrations());
      console.log(`Migration complete: ${count} applied`);
    } else if (command === 'provision') {
      await provisionRuntime(client, config, runtimeEnv, env.DATABASE_CA_FILE, env.DATABASE_MODE);
      console.log('Runtime role provisioned; .env.runtime created (not printed).');
    } else throw new Error('Unknown database command');
  } finally { await client.end({ timeout: 5 }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv[2]).catch(error => {
    // Errors may carry query text or credentials. Never print full driver errors.
    const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,48}$/.test(error.code) ? error.code : 'CHECK_CONFIG_OR_HISTORY';
    console.error(`Database command failed (${code}). See DATABASE-ARCHITECTURE-README.md.`);
    process.exitCode = 1;
  });
}
