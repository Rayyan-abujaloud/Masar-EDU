import postgres from 'postgres';
import type { DatabaseConnection } from './config.js';
export function openDatabase(config: DatabaseConnection, migration = false) {
  return postgres(config.url, {
    ssl: config.ssl, max: migration ? 1 : 2, connect_timeout: 8,
    idle_timeout: 20, max_lifetime: 300, prepare: false,
    query_timeout: migration ? 60 : 8, queue_timeout: 8,
    onnotice: () => {},
  });
}
