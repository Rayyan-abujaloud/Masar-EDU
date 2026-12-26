import { parseConfig } from './config/env.js';
import { createRuntimeDatabase } from './database/runtime.js';
import { createRuntimeAuth } from './modules/auth/runtime.js';
import { createApp } from './app.js';

async function main(): Promise<void> {
  const config = parseConfig(process.env);
  const auth = createRuntimeAuth(process.env);
  const database = createRuntimeDatabase(process.env);

  const app = await createApp(config, {
    ...(database ? { database, profiles: database.profiles, details: database.details, learningProgress: database.learningProgress } : {}),
    ...(auth ? { auth } : {}),
  }).catch(async (error: unknown) => {
    auth?.close();
    await database?.close();
    throw error;
  });

  let closing = false;

  async function shutdown(): Promise<void> {
    if (closing) return;

    closing = true;

    const deadline = setTimeout(
      () => process.exit(1),
      10000
    ).unref();

    try {
      await app.close();
    } catch {
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  }

  process.once('SIGINT', () => {
    void shutdown();
  });

  process.once('SIGTERM', () => {
    void shutdown();
  });

  try {
    await app.listen({
      host: config.host,
      port: config.port,
    });
  } catch {
    await shutdown();

    throw new Error(
      'Backend startup failed; check configuration and port availability'
    );
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error &&
    error.message.startsWith('Invalid configuration: ')
      ? error.message
      : 'Backend startup failed; check dependencies, configuration and port availability';

  console.error(message);
  process.exitCode = 1;
});
