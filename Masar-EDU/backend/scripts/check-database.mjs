import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { parseDatabaseConnection } from '../build/database/config.js';
import { openDatabase } from '../build/database/connection.js';
import { createCatalogRepository } from '../build/database/repository.js';
let client;
try {
  const config = parseDatabaseConnection(parseEnv(readFileSync('.env.runtime', 'utf8')), 'runtime');
  if (!config) throw new Error('Database disabled');
  client = openDatabase(config);
  const catalog = createCatalogRepository(client);
  if (!(await catalog.probe())) throw new Error('Database not ready');
  const courses = await catalog.listCourses();
  const chapters = await catalog.listChapters('java');
  const concepts = await catalog.listConcepts('java');
  console.log('Runtime database: READY');
  console.log('Verified role: masar_runtime');
  console.log('Schema version:', await catalog.schemaVersion());
  console.log('Courses:', courses.length, '| Java chapters:', chapters.length, '| Concepts:', concepts.length);
  if (!config.ssl) console.log('Local test connection only');
  else console.log('TLS verification: enabled');
} catch (error) {
  const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,48}$/.test(error.code) ? error.code : 'CHECK_CONFIG_OR_SCHEMA';
  console.error(`Runtime database check failed (${code})`);
  process.exitCode = 1;
} finally { if (client) await client.end({ timeout: 5 }); }
