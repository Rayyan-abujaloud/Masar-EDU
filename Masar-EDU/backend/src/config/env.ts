export type Env = Record<string, string | undefined>;
export interface Config {
  environment: 'development' | 'test' | 'production';
  host: '127.0.0.1' | '0.0.0.0';
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  frontendOrigin: string;
  docs: boolean;
  rateLimitMax: number;
}
function invalid(key: string): never {
  // Never include the supplied value (it may contain sensitive data).
  throw new Error(`Invalid configuration: ${key}`);
}
function choice<T extends string>(key: string, value: string, options: readonly T[]): T {
  if (!options.includes(value as T)) invalid(key);
  return value as T;
}
function integer(key: string, value: string, min: number, max: number): number {
  if (!/^\d+$/.test(value)) invalid(key);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) invalid(key);
  return n;
}
function boolean(key: string, value: string): boolean {
  return choice(key, value, ['true', 'false'] as const) === 'true';
}
export function parseConfig(env: Env): Readonly<Config> {
  const environment = choice('NODE_ENV', env.NODE_ENV ?? 'development', ['development', 'test', 'production'] as const);
  const host = choice('HOST', env.HOST ?? '127.0.0.1', ['127.0.0.1', '0.0.0.0'] as const);
  const container = boolean('ALLOW_CONTAINER_BIND', env.ALLOW_CONTAINER_BIND ?? 'false');
  if (host === '0.0.0.0' && (!container || environment === 'production')) invalid('HOST');
  const docs = boolean('ENABLE_API_DOCS', env.ENABLE_API_DOCS ?? (environment === 'production' ? 'false' : 'true'));
  if (environment === 'production' && docs) invalid('ENABLE_API_DOCS');
  const frontendOrigin = env.FRONTEND_ORIGIN ?? 'http://127.0.0.1:5500';
  // Phase 05.1 is deliberately local-only. No arbitrary remote origins.
  if (frontendOrigin !== 'http://127.0.0.1:5500') invalid('FRONTEND_ORIGIN');
  return Object.freeze({
    environment, host,
    port: integer('PORT', env.PORT ?? '3001', 1024, 65535),
    logLevel: choice('LOG_LEVEL', env.LOG_LEVEL ?? 'info', ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const),
    frontendOrigin, docs,
    rateLimitMax: integer('RATE_LIMIT_MAX', env.RATE_LIMIT_MAX ?? '120', 1, 10000),
  });
}
