import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAuthConfig } from '../build/modules/auth/config.js';

const valid = {
  AUTH_MODE: 'google',
  SUPABASE_AUTH_URL: 'https://abcdefghijklmnopqrst.supabase.co/',
  SUPABASE_AUTH_PUBLISHABLE_KEY: 'sb_publishable_' + 'x'.repeat(32),
  AUTH_ALLOWED_EMAILS: 'student@example.com, Student@example.com ',
};

test('authentication is disabled by default', () => {
  assert.deepEqual(parseAuthConfig({}), { mode: 'disabled' });
});

test('valid Google configuration is normalized and frozen', () => {
  const config = parseAuthConfig(valid);

  assert.equal(config.mode, 'google');
  assert.equal(config.supabaseUrl, 'https://abcdefghijklmnopqrst.supabase.co');
  assert.deepEqual(config.allowedEmails, ['student@example.com']);
  assert.equal(config.redirectUrl, 'http://127.0.0.1:5500/api/v1/auth/callback');
  assert.ok(Object.isFrozen(config));
  assert.ok(Object.isFrozen(config.allowedEmails));
});

test('unknown authentication modes are rejected', () => {
  assert.throws(
    () => parseAuthConfig({ ...valid, AUTH_MODE: 'unknown' }),
    { message: 'Invalid configuration: AUTH_MODE' }
  );
});

test('Google authentication is development-only', () => {
  assert.throws(
    () => parseAuthConfig({ ...valid, NODE_ENV: 'production' }),
    { message: 'Invalid configuration: AUTH_MODE' }
  );
});

test('invalid Supabase URLs are rejected', () => {
  for (const url of [
    '',
    'http://abcdefghijklmnopqrst.supabase.co',
    'https://example.com',
    'https://abcdefghijklmnopqrst.supabase.co.evil.example',
    'https://abcdefghijklmnopqrst.supabase.co/auth/v1',
    'https://abcdefghijklmnopqrst.supabase.co?test=1',
  ]) {
    assert.throws(
      () => parseAuthConfig({ ...valid, SUPABASE_AUTH_URL: url }),
      { message: 'Invalid configuration: SUPABASE_AUTH_URL' }
    );
  }
});

test('missing and privileged keys are rejected without leaking values', () => {
  for (const key of [
    '',
    'sb_secret_' + 'x'.repeat(32),
    'invalid-key',
  ]) {
    assert.throws(
      () => parseAuthConfig({
        ...valid,
        SUPABASE_AUTH_PUBLISHABLE_KEY: key,
      }),
      { message: 'Invalid configuration: SUPABASE_AUTH_PUBLISHABLE_KEY' }
    );
  }
});

test('missing or invalid test-user allowlists are rejected', () => {
  for (const emails of [
    '',
    'invalid-email',
    'student@example.com,invalid',
    Array.from({ length: 17 }, (_, i) => `student${i}@example.com`).join(','),
  ]) {
    assert.throws(
      () => parseAuthConfig({ ...valid, AUTH_ALLOWED_EMAILS: emails }),
      { message: 'Invalid configuration: AUTH_ALLOWED_EMAILS' }
    );
  }
});
