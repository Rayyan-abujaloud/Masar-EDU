// One-time developer setup: move the existing admin URI out of server .env.
import { readFile, writeFile, mkdir, copyFile, rename } from 'node:fs/promises';
import { constants } from 'node:fs';
import { parseEnv } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';
try {
  const current = await readFile('.env', 'utf8');
  const env = parseEnv(current);
  if (!env.DATABASE_MIGRATION_URL) throw new Error('Migration URL missing');
  const url = new URL(env.DATABASE_MIGRATION_URL);
  if (!url.password || !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) || url.port !== '5432' || !/^postgres\.[a-z0-9]{20}$/.test(url.username) || url.pathname !== '/postgres' || url.search || url.hash) throw new Error('Unexpected migration URL');
  const lines = current.split(/\r?\n/);
  const matches = lines.filter(line => /^\s*(?:export\s+)?DATABASE_MIGRATION_URL\s*=/.test(line));
  if (matches.length !== 1 || parseEnv(matches[0]).DATABASE_MIGRATION_URL !== env.DATABASE_MIGRATION_URL) throw new Error('Migration URL must be one line');
  const source = join(homedir(), 'Downloads', 'prod-ca-2021.crt');
  const cert = await readFile(source);
  if (!cert.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Invalid certificate');
  await mkdir('certs', { recursive: true });
  try { await copyFile(source, 'certs/prod-ca-2021.crt', constants.COPYFILE_EXCL); }
  catch (e) { if (e.code !== 'EEXIST' || !(await readFile('certs/prod-ca-2021.crt')).equals(cert)) throw e; }
  // Do not overwrite existing migration configuration. No secrets on stdout.
  await writeFile('.env.migration', `DATABASE_MODE=supabase\nDATABASE_MIGRATION_URL="${url.href}"\nDATABASE_CA_FILE=certs/prod-ca-2021.crt\n`, { flag: 'wx', mode: 0o600 });
  const clean = lines.filter(line => !/^\s*(?:export\s+)?DATABASE_MIGRATION_URL\s*=/.test(line)).join('\n');
  await writeFile('.env.prepare.tmp', clean, { flag: 'wx', mode: 0o600 });
  await rename('.env.prepare.tmp', '.env');
  console.log('Local configuration: READY. Migration credentials separated; TLS certificate copied.');
} catch {
  console.error('Setup did not finish. Check .env, .env.migration and Downloads certificate locally. Do not delete either credential file or print its contents.');
  process.exitCode = 1;
}
