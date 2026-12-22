import { createClient, type User } from '@supabase/supabase-js';
import type { AuthConfig } from './config.js';

type GoogleConfig = Extract<AuthConfig, { mode: 'google' }>;

export interface VerifiedIdentity {
  readonly id: string;
  readonly email: string;
}

export interface ProviderSession {
  readonly identity: VerifiedIdentity;
  readIdentity(): Promise<VerifiedIdentity>;
  signOut(): Promise<void>;
}

export class AuthProviderError extends Error {
  constructor(readonly kind: 'denied' | 'unavailable') {
    super(`Authentication provider: ${kind}`);
    this.name = 'AuthProviderError';
  }
}

function safeError(error: unknown): AuthProviderError {
  if (error instanceof AuthProviderError) return error;

  const candidate = error as {
    status?: number;
    name?: string;
  } | null;

  const denied =
    [400, 401, 403, 422].includes(candidate?.status ?? 0) ||
    candidate?.name === 'AuthSessionMissingError';

  return new AuthProviderError(denied ? 'denied' : 'unavailable');
}

async function safeCall<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw safeError(error);
  }
}

function verifyIdentity(
  user: User | null,
  config: GoogleConfig
): VerifiedIdentity {
  const email = user?.email?.trim().toLowerCase();

  if (
    !user ||
    !email ||
    !user.email_confirmed_at ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id) ||
    !config.allowedEmails.includes(email)
  ) {
    throw new AuthProviderError('denied');
  }

  return Object.freeze({ id: user.id, email });
}

export function createGoogleProvider(
  config: GoogleConfig,
  fetchImpl: typeof fetch = fetch
) {
  return {
    async begin() {
      // A separate, server-only storage instance per OAuth attempt.
      const storage = new Map<string, string>();

      const client = createClient(
        config.supabaseUrl,
        config.publishableKey,
        {
          auth: {
            flowType: 'pkce',
            persistSession: true,
            autoRefreshToken: false,
            detectSessionInUrl: false,
            storage: {
              getItem: key => storage.get(key) ?? null,
              setItem: (key, value) => { storage.set(key, value); },
              removeItem: key => { storage.delete(key); },
            },
          },
          global: {
            fetch: (input, init) => fetchImpl(input, {
              ...init,
              redirect: 'error',
              signal: init?.signal
                ? AbortSignal.any([
                    init.signal,
                    AbortSignal.timeout(8000),
                  ])
                : AbortSignal.timeout(8000),
            }),
          },
        }
      );

      const start = await safeCall(() =>
        client.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: config.redirectUrl,
            scopes: 'openid email profile',
            skipBrowserRedirect: true,
          },
        })
      );

      if (start.error || !start.data.url) {
        storage.clear();
        throw new AuthProviderError('unavailable');
      }

      const url = new URL(start.data.url);

      if (
        url.origin !== config.supabaseUrl ||
        url.pathname !== '/auth/v1/authorize' ||
        url.searchParams.get('provider') !== 'google' ||
        url.searchParams.get('redirect_to') !== config.redirectUrl ||
        !url.searchParams.get('code_challenge') ||
        url.searchParams.get('code_challenge_method')?.toLowerCase() !== 's256'
      ) {
        storage.clear();
        throw new AuthProviderError('unavailable');
      }

      let consumed = false;

      async function readIdentity() {
        const result = await safeCall(() => client.auth.getUser());

        if (result.error) throw safeError(result.error);

        return verifyIdentity(result.data.user, config);
      }

      async function signOut(): Promise<void> {
        try {
          const result = await safeCall(() =>
            client.auth.signOut({ scope: 'local' })
          );

          if (result.error) throw safeError(result.error);
        } finally {
          storage.clear();
        }
      }

      return Object.freeze({
        authorizationUrl: url.href,

        async complete(code: string): Promise<ProviderSession> {
          if (consumed) throw new AuthProviderError('denied');
          consumed = true;

          if (!code || code.length > 4096 || /[\s\x00-\x1f]/.test(code)) {
            storage.clear();
            throw new AuthProviderError('denied');
          }

          try {
            const exchange = await safeCall(() =>
              client.auth.exchangeCodeForSession(code)
            );

            if (exchange.error) throw safeError(exchange.error);
            if (!exchange.data.session) throw new AuthProviderError('denied');

            const identity = await readIdentity();

            return Object.freeze({
              identity,
              async readIdentity() {
                const current = await readIdentity();

                if (current.id !== identity.id) {
                  throw new AuthProviderError('denied');
                }

                return current;
              },
              signOut,
            });
          } catch (error) {
            try { await signOut(); } catch { /* Local storage is cleared. */ }
            throw safeError(error);
          }
        },
      });
    },
  };
}
