import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseAuthConfig } from '../build/modules/auth/config.js';

import {
  createGoogleProvider,
  AuthProviderError,
} from '../build/modules/auth/provider.js';

const config = parseAuthConfig({
  AUTH_MODE: 'google',
  SUPABASE_AUTH_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_AUTH_PUBLISHABLE_KEY: 'sb_publishable_' + 'x'.repeat(32),
  AUTH_ALLOWED_EMAILS: 'student@example.com',
});

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'student@example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};

function fixture(identity = user) {
  const calls = [];
  const encode = value =>
    Buffer.from(JSON.stringify(value)).toString('base64url');

  const accessToken = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({
      sub: identity.id,
      aud: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
    'test-signature',
  ].join('.');

  const fetchImpl = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);

    assert.equal(url.origin, config.supabaseUrl);

    const body = request.method === 'POST'
      ? await request.text()
      : '';

    calls.push({
      path: url.pathname,
      query: url.search,
      body,
    });

    if (url.pathname === '/auth/v1/token') {
      return Response.json({
        access_token: accessToken,
        refresh_token: 'fixture-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        user: identity,
      });
    }

    if (url.pathname === '/auth/v1/user') {
      return Response.json(identity);
    }

    if (url.pathname === '/auth/v1/logout') {
      return new Response(null, { status: 204 });
    }

    return Response.json(
      { message: 'Unexpected fixture request' },
      { status: 400 },
    );
  };

  return {
    provider: createGoogleProvider(config, fetchImpl),
    calls,
  };
}

test('Google OAuth uses fixed Supabase URL and PKCE', async () => {
  const { provider, calls } = fixture();
  const attempt = await provider.begin();
  const url = new URL(attempt.authorizationUrl);

  assert.equal(url.origin, config.supabaseUrl);
  assert.equal(url.pathname, '/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), config.redirectUrl);

  assert.equal(
    url.searchParams.get('code_challenge_method')?.toLowerCase(),
    's256'
  );

  assert.ok(url.searchParams.get('code_challenge'));
  assert.equal(calls.length, 0);
});

test('OAuth attempts have independent PKCE challenges', async () => {
  const { provider } = fixture();

  const first = new URL((await provider.begin()).authorizationUrl);
  const second = new URL((await provider.begin()).authorizationUrl);

  assert.notEqual(
    first.searchParams.get('code_challenge'),
    second.searchParams.get('code_challenge')
  );
});

test('valid callback exchanges code and checks verified identity', async () => {
  const { provider, calls } = fixture();
  const attempt = await provider.begin();
  const session = await attempt.complete('fixture-auth-code');

  assert.deepEqual(session.identity, {
    id: user.id,
    email: user.email,
  });

  const exchange = calls.find(call => call.path === '/auth/v1/token');
  assert.ok(exchange);

  const body = JSON.parse(exchange.body);
  assert.equal(body.auth_code, 'fixture-auth-code');
  assert.ok(body.code_verifier);

  const challenge = createHash('sha256')
    .update(body.code_verifier)
    .digest('base64url');

  assert.equal(
    challenge,
    new URL(attempt.authorizationUrl).searchParams.get('code_challenge')
  );

  assert.ok(calls.some(call => call.path === '/auth/v1/user'));

  await session.signOut();
  assert.ok(calls.some(call => call.path === '/auth/v1/logout'));
});

test('accounts outside the allowlist are denied', async () => {
  const { provider } = fixture({
    ...user,
    email: 'unauthorized@example.com',
  });

  const attempt = await provider.begin();

  await assert.rejects(
    attempt.complete('fixture-auth-code'),
    { name: 'AuthProviderError', kind: 'denied' }
  );
});

test('unverified email addresses are denied', async () => {
  const { provider } = fixture({
    ...user,
    email_confirmed_at: undefined,
  });

  const attempt = await provider.begin();

  await assert.rejects(
    attempt.complete('fixture-auth-code'),
    { name: 'AuthProviderError', kind: 'denied' }
  );
});

test('invalid and previously consumed callbacks are denied', async () => {
  const { provider, calls } = fixture();
  const attempt = await provider.begin();

  await assert.rejects(
    attempt.complete(''),
    AuthProviderError
  );

  await assert.rejects(
    attempt.complete('fixture-auth-code'),
    { name: 'AuthProviderError', kind: 'denied' }
  );

  assert.equal(calls.length, 0);
});
