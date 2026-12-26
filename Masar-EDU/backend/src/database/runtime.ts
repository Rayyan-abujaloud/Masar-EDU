import type { Env } from '../config/env.js';

import { parseDatabaseConnection } from './config.js';
import { openDatabase } from './connection.js';
import { createCatalogRepository } from './repository.js';
import { createProfileRepository } from './profile-repository.js';
import { createProfileDetailsRepository } from './profile-details-repository.js';
import { createLearningProgressRepository } from './learning-progress-repository.js';
import { createDatabaseHealth } from './health.js';

export function createRuntimeDatabase(env: Env) {
  const config = parseDatabaseConnection(
    env,
    'runtime'
  );

  if (!config) return undefined;

  const client = openDatabase(config);

  const catalog = createCatalogRepository(client);
  const profiles = createProfileRepository(client);

  const details = createProfileDetailsRepository(client);
  const learningProgress = createLearningProgressRepository(client);
  const health = createDatabaseHealth(
    () => catalog.probe(),
    () => client.end({ timeout: 5 })
  );

  return Object.freeze({
    ...health,
    profiles,
    details,
    learningProgress,
  });
}
