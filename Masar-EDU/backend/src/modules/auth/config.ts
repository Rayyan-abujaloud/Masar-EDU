import type { Env } from '../../config/env.js';

export type AuthConfig = Readonly<
  | { mode: 'disabled' }
  | {
      mode: 'google';
      supabaseUrl: string;
      publishableKey: string;
      redirectUrl: string;
      allowedEmails: readonly string[];
    }
>;

function invalid(key: string): never {
  throw new Error(`Invalid configuration: ${key}`);
}

export function parseAuthConfig(env: Env): AuthConfig {
  const mode = env.AUTH_MODE ?? 'disabled';

  if (mode === 'disabled') {
    return Object.freeze({ mode: 'disabled' });
  }

  if (mode !== 'google') invalid('AUTH_MODE');

  // Phase 05.3 is development-only.
  if (env.NODE_ENV === 'production') invalid('AUTH_MODE');

  const url = env.SUPABASE_AUTH_URL ?? '';

  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) {
    invalid('SUPABASE_AUTH_URL');
  }

  const key = env.SUPABASE_AUTH_PUBLISHABLE_KEY ?? '';

  if (!/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(key)) {
    invalid('SUPABASE_AUTH_PUBLISHABLE_KEY');
  }

  const allowedEmails = [
    ...new Set(
      (env.AUTH_ALLOWED_EMAILS ?? '')
        .split(',')
        .map(email => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];

  if (
    allowedEmails.length === 0 ||
    allowedEmails.length > 16 ||
    allowedEmails.some(
      email => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)
    )
  ) {
    invalid('AUTH_ALLOWED_EMAILS');
  }

  return Object.freeze({
    mode: 'google',
    supabaseUrl: new URL(url).origin,
    publishableKey: key,
    redirectUrl: 'http://127.0.0.1:5500/api/v1/auth/callback',
    allowedEmails: Object.freeze(allowedEmails),
  });
}
