import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export const AUTH_ATTEMPT_TTL_MS = 5 * 60_000;
export const SESSION_TTL_MS = 8 * 60 * 60_000;
export const SESSION_IDLE_MS = 30 * 60_000;
export const MAX_AUTH_ATTEMPTS = 128;
export const MAX_SESSIONS = 128;

interface StoreOptions {
  ttlMs: number;
  maxEntries: number;
  idleMs?: number;
  now?: () => number;
}

interface Entry<T> {
  value: T;
  expiresAt: number;
  lastAccess: number;
}

export class AuthStoreCapacityError extends Error {
  constructor() {
    super('Authentication store capacity exceeded');
    this.name = 'AuthStoreCapacityError';
  }
}

export function createExpiringStore<T extends object>(options: StoreOptions) {
  const { ttlMs, maxEntries, idleMs = ttlMs } = options;
  const now = options.now ?? (() => performance.now());

  if (
    !Number.isSafeInteger(ttlMs) ||
    ttlMs <= 0 ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries <= 0 ||
    !Number.isSafeInteger(idleMs) ||
    idleMs <= 0 ||
    idleMs > ttlMs
  ) {
    throw new Error('Invalid authentication store configuration');
  }

  const entries = new Map<string, Entry<T>>();

  function expired(entry: Entry<T>, time: number): boolean {
    return time >= entry.expiresAt || time - entry.lastAccess >= idleMs;
  }

  function prune(time: number): void {
    for (const [id, entry] of entries) {
      if (expired(entry, time)) entries.delete(id);
    }
  }

  function create(value: T): string {
    const time = now();
    prune(time);

    if (entries.size >= maxEntries) {
      throw new AuthStoreCapacityError();
    }

    let id: string;

    do {
      id = randomBytes(32).toString('hex');
    } while (entries.has(id));

    entries.set(id, {
      value,
      expiresAt: time + ttlMs,
      lastAccess: time,
    });

    return id;
  }

  function get(id: string): T | undefined {
    if (!/^[a-f0-9]{64}$/.test(id)) return undefined;

    const entry = entries.get(id);
    if (!entry) return undefined;

    const time = now();

    if (expired(entry, time)) {
      entries.delete(id);
      return undefined;
    }

    entry.lastAccess = time;
    return entry.value;
  }

  function take(id: string): T | undefined {
    const value = get(id);
    entries.delete(id);
    return value;
  }

  return Object.freeze({
    create,
    get,
    take,
    delete: (id: string) => entries.delete(id),
    clear: () => entries.clear(),
    size: () => {
      prune(now());
      return entries.size;
    },
  });
}
