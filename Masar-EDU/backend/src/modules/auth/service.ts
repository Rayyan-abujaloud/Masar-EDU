import {
  createExpiringStore,
  AUTH_ATTEMPT_TTL_MS,
  SESSION_TTL_MS,
  SESSION_IDLE_MS,
  MAX_AUTH_ATTEMPTS,
  MAX_SESSIONS,
} from './session-store.js';

import {
  AuthProviderError,
  type ProviderSession,
  type VerifiedIdentity,
  type createGoogleProvider,
} from './provider.js';

type Provider = ReturnType<typeof createGoogleProvider>;
type Attempt = Awaited<ReturnType<Provider['begin']>>;

interface ActiveSession {
  providerSession: ProviderSession;
  pending: Promise<VerifiedIdentity> | undefined;
}

interface ServiceOptions {
  now?: () => number;
  maxAttempts?: number;
  maxSessions?: number;
}

export function createAuthService(
  provider: Provider,
  options: ServiceOptions = {}
) {
  const clock = options.now ? { now: options.now } : {};

  const attempts = createExpiringStore<Attempt>({
    ttlMs: AUTH_ATTEMPT_TTL_MS,
    maxEntries: options.maxAttempts ?? MAX_AUTH_ATTEMPTS,
    ...clock,
  });

  const sessions = createExpiringStore<ActiveSession>({
    ttlMs: SESSION_TTL_MS,
    idleMs: SESSION_IDLE_MS,
    maxEntries: options.maxSessions ?? MAX_SESSIONS,
    ...clock,
  });

  let closed = false;

  function ensureOpen(): void {
    if (closed) throw new AuthProviderError('unavailable');
  }

  async function begin() {
    ensureOpen();

    const attempt = await provider.begin();

    ensureOpen();

    return {
      attemptId: attempts.create(attempt),
      authorizationUrl: attempt.authorizationUrl,
    };
  }

  async function complete(attemptId: string, code: string) {
    ensureOpen();

    const attempt = attempts.take(attemptId);

    if (!attempt) {
      throw new AuthProviderError('denied');
    }

    const providerSession = await attempt.complete(code);

    try {
      ensureOpen();

      const sessionId = sessions.create({
        providerSession,
        pending: undefined,
      });

      return {
        sessionId,
        identity: providerSession.identity,
      };
    } catch (error) {
      try {
        await providerSession.signOut();
      } catch {
        // A failed upstream logout must not create a local session.
      }

      throw error;
    }
  }

  async function readSession(
    sessionId: string
  ): Promise<VerifiedIdentity | null> {
    ensureOpen();

    const record = sessions.get(sessionId);
    if (!record) return null;

    if (!record.pending) {
      record.pending = Promise.resolve().then(() =>
        record.providerSession.readIdentity()
      );
    }

    const pending = record.pending;

    try {
      const identity = await pending;

      // Do not accept results arriving after logout or expiry.
      if (closed || sessions.get(sessionId) !== record) {
        return null;
      }

      return identity;
    } catch (error) {
      if (closed || sessions.get(sessionId) !== record) {
        return null;
      }

      if (
        error instanceof AuthProviderError &&
        error.kind === 'denied'
      ) {
        sessions.delete(sessionId);
        return null;
      }

      throw new AuthProviderError('unavailable');
    } finally {
      if (record.pending === pending) {
        record.pending = undefined;
      }
    }
  }

  async function logout(sessionId: string): Promise<
    'confirmed' | 'unconfirmed' | 'not_applicable'
  > {
    const record = sessions.take(sessionId);

    if (!record) return 'not_applicable';

    // Remove local access first, even when the provider is offline.
    try {
      if (record.pending) {
        await record.pending.catch(() => undefined);
      }

      await record.providerSession.signOut();

      return 'confirmed';
    } catch {
      return 'unconfirmed';
    }
  }

  function close(): void {
    closed = true;
    attempts.clear();
    sessions.clear();
  }

  return Object.freeze({
    begin,
    complete,
    readSession,
    logout,
    cancelAttempt: (id: string) => attempts.delete(id),
    close,
  });
}
