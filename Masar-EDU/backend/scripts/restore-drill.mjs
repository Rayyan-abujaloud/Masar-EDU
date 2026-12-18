// Restores into a NEW database in the disposable local test container only.
// Optional file: a scoped cloud dump. With no file, uses a local test dump.
import { spawn } from 'node:child_process';
import { open } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const target = 'masar_restore_' + randomBytes(6).toString('hex');
const base = ['compose', '-f', 'docker-compose.db-test.yml', 'exec', '-T', 'db-test'];
let created = false, input;
function exec(args, stdin = 'ignore', capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', [...base, ...args], { cwd: root, stdio: [stdin, capture ? 'pipe' : 'ignore', 'ignore'], windowsHide: true });
    let output = ''; if (capture) child.stdout.on('data', chunk => { output += chunk.toString(); });
    child.once('error', reject); child.once('close', code => code === 0 ? resolve(output.trim()) : reject(new Error('Local Docker command failed')));
  });
}
try {
  if (process.argv[2]) input = await open(process.argv[2], 'r');
  // This container must have been initialized and migrated by test:db first.
  await exec(['createdb', '-U', 'postgres', target]); created = true;
  if (input) await exec(['pg_restore', '-U', 'postgres', '-d', target, '--no-owner', '--no-acl', '--exit-on-error'], input.fd);
  else {
    const dump = `/tmp/${target}.dump`;
    try {
      await exec(['pg_dump', '-U', 'postgres', '-d', 'masar_test', '--format=custom', '--schema=masar', '--schema=masar_migrations', '--file=' + dump]);
      await exec(['pg_restore', '-U', 'postgres', '-d', target, '--no-owner', '--no-acl', '--exit-on-error', dump]);
    } finally { await exec(['rm', '-f', dump]).catch(() => {}); }
  }
  // ACLs are environment-specific; reapply the reviewed phase-05.2 grants.
  await exec(['psql', '-U', 'postgres', '-d', target, '-v', 'ON_ERROR_STOP=1', '-c', 'REVOKE ALL ON SCHEMA masar, masar_migrations FROM PUBLIC; REVOKE ALL ON ALL TABLES IN SCHEMA masar, masar_migrations FROM PUBLIC; GRANT USAGE ON SCHEMA masar TO masar_runtime; GRANT SELECT ON masar.schema_state, masar.courses, masar.chapters, masar.concepts TO masar_runtime;']);
  const result = await exec(['psql', '-U', 'postgres', '-d', target, '-At', '-v', 'ON_ERROR_STOP=1', '-c', "SELECT version || '|' || (SELECT count(*) FROM masar.courses) || '|' || (SELECT count(*) FROM masar.chapters) || '|' || (SELECT count(*) FROM masar.concepts) || '|' || (SELECT count(*) FROM masar_migrations.history) FROM masar.schema_state WHERE id=1"], 'ignore', true);
  if (result !== '1|1|7|26|1') throw new Error('Restored catalog validation failed');
  const perms = await exec(['psql', '-U', 'postgres', '-d', target, '-At', '-v', 'ON_ERROR_STOP=1', '-c', "SELECT has_table_privilege('masar_runtime','masar.courses','SELECT') AND NOT has_table_privilege('masar_runtime','masar.courses','INSERT') AND NOT has_schema_privilege('masar_runtime','masar_migrations','USAGE')"], 'ignore', true);
  if (perms !== 't') throw new Error('Restored privileges validation failed');
  console.log('Local restore drill: PASSED (schema 1, 1 course, 7 chapters, 26 concepts, 1 migration, restricted ACL).');
} catch { console.error('Local restore drill failed; verify the disposable db-test container and run test:db first.'); process.exitCode = 1; }
finally {
  if (input) await input.close();
  if (created) await exec(['dropdb', '-U', 'postgres', target]).catch(() => { console.error('Could not remove the temporary local restore database:', target); process.exitCode = 1; });
}
