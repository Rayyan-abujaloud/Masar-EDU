import type { Env } from '../../config/env.js';

import { parseAuthConfig } from './config.js';
import { createGoogleProvider } from './provider.js';
import { createAuthService } from './service.js';

export function createRuntimeAuth(env: Env) {
  const config = parseAuthConfig(env);

  if (config.mode === 'disabled') {
    return undefined;
  }

  const provider = createGoogleProvider(config);

  return createAuthService(provider);
}
