import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
const migrationsDir = new URL('../migrations/', import.meta.url);
export async function readMigrations(dir = migrationsDir) {
  const names = (await readdir(dir)).filter(n => n.endsWith('.sql')).sort();
  if (!names.length || names.some((n, i) => !new RegExp(`^${String(i + 1).padStart(4, '0')}_[a-z0-9_]+\\.sql$`).test(n))) throw new Error('Invalid migration sequence');
  return Promise.all(names.map(async name => {
    // Normalize LF for identical migration history on Windows and Linux.
    const content = (await readFile(new URL(name, dir), 'utf8')).replace(/\r\n/g, '\n');
    return { name, content, checksum: createHash('sha256').update(content).digest('hex') };
  }));
}
export function pendingMigrations(files, applied) {
  if (applied.length > files.length) throw new Error('Unknown migration history');
  for (let i = 0; i < applied.length; i++) {
    if (applied[i].name !== files[i].name || applied[i].checksum !== files[i].checksum) throw new Error('Migration history mismatch');
  }
  return files.slice(applied.length);
}
