// Scoped logical backup, not a complete Supabase project backup. No cloud restore.
import { spawn } from 'node:child_process';
import { open, mkdir, unlink, readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { parseDatabaseConnection } from '../build/database/config.js';
let path, handle;
try {
  const migrationEnv = parseEnv(await readFile(new URL('../.env.migration', import.meta.url), 'utf8'));
  if (migrationEnv.DATABASE_MODE !== 'supabase') throw new Error('Supabase configuration required');
  const cfg = parseDatabaseConnection(migrationEnv, 'migration');
  if (!cfg?.ssl) throw new Error('TLS required');
  const url = new URL(cfg.url);
  const ca = resolve(migrationEnv.DATABASE_CA_FILE);
  await mkdir('backups', { recursive: true });
  path = resolve('backups', `masar-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`);
  handle = await open(path, 'wx', 0o600);
  const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port, PGDATABASE: url.pathname.slice(1), PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/run/masar-ca.crt', PGCONNECT_TIMEOUT: '15' };
  // Password is passed by environment, never argv or stdout. Local Docker admins
  // can inspect container environment; use a trusted machine only.
  delete env.DATABASE_MIGRATION_URL; delete env.DATABASE_URL;
  const args = ['run', '--rm', '--mount', `type=bind,source=${ca},target=/run/masar-ca.crt,readonly`, ...['PGHOST','PGPORT','PGDATABASE','PGUSER','PGPASSWORD','PGSSLMODE','PGSSLROOTCERT','PGCONNECT_TIMEOUT'].flatMap(k => ['-e', k]), 'postgres:17-bookworm', 'pg_dump', '--format=custom', '--schema=masar', '--schema=masar_migrations', '--no-owner', '--no-acl'];
  await new Promise((ok, fail) => {
    const child = spawn('docker', args, { env, stdio: ['ignore', handle.fd, 'ignore'], windowsHide: true });
    child.once('error', fail); child.once('close', code => code === 0 ? ok() : fail(new Error('pg_dump failed')));
  });
  await handle.close(); handle = undefined;
  console.log('Scoped database backup complete:', path);
} catch {
  // Remove only a file actually opened by this invocation.
  if (handle) { await handle.close(); await unlink(path).catch(() => {}); }
  console.error('Backup failed. Check Docker, migration credentials, certificate and connection. No database changes made.');
  process.exitCode = 1;
}
