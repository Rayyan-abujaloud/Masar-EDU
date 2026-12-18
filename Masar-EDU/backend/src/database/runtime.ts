import type { Env } from '../config/env.js';
import { parseDatabaseConnection } from './config.js';
import { openDatabase } from './connection.js';
import { createCatalogRepository } from './repository.js';
import { createDatabaseHealth } from './health.js';
export function createRuntimeDatabase(env: Env) {
  const config = parseDatabaseConnection(env, 'runtime');
  if (!config) return undefined;
  const client = openDatabase(config);
  const repository = createCatalogRepository(client);
  return createDatabaseHealth(() => repository.probe(), () => client.end({ timeout: 5 }));
}
