import type { Env } from '../config/env.js';
import { readFileSync } from 'node:fs';
export type DatabaseStatus = 'disabled' | 'checking' | 'ready' | 'unavailable';
export interface DatabaseConnection {
  url: string;
  ssl: false | { ca: Buffer; rejectUnauthorized: true; servername: string };
}
const invalid = (key: string): never => { throw new Error(`Invalid configuration: ${key}`); };
export function parseDatabaseConnection(env: Env, purpose: 'runtime' | 'migration'): DatabaseConnection | null {
  const mode = env.DATABASE_MODE ?? 'disabled';
  if (purpose === 'runtime' && mode === 'disabled') return null;
  if (mode !== 'supabase' && mode !== 'local-test') return invalid('DATABASE_MODE');
  const key = purpose === 'runtime' ? 'DATABASE_URL' : 'DATABASE_MIGRATION_URL';
  const raw = env[key];
  if (!raw) return invalid(key);
  let url: URL;
  try { url = new URL(raw); decodeURIComponent(url.username); decodeURIComponent(url.password); }
  catch { return invalid(key); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.password || url.search || url.hash) return invalid(key);
  const role = purpose === 'runtime' ? 'masar_runtime' : 'postgres';
  if (mode === 'local-test') {
    if (env.NODE_ENV !== 'test' || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/masar_test' || url.username !== role) return invalid(key);
    return { url: raw, ssl: false };
  }
  if (!/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) || url.port !== '5432' || url.pathname !== '/postgres' || !new RegExp(`^${role}\\.[a-z0-9]{20}$`).test(url.username)) return invalid(key);
  if (!env.DATABASE_CA_FILE) return invalid('DATABASE_CA_FILE');
  let ca: Buffer;
  try { ca = readFileSync(env.DATABASE_CA_FILE); }
  catch { return invalid('DATABASE_CA_FILE'); }
  if (!ca.includes('-----BEGIN CERTIFICATE-----')) return invalid('DATABASE_CA_FILE');
  return { url: raw, ssl: { ca, rejectUnauthorized: true, servername: url.hostname } };
}
