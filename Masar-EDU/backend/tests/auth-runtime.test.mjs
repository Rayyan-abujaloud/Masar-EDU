import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRuntimeAuth,
} from '../build/modules/auth/runtime.js';

test('runtime authentication is disabled by default', () => {
  assert.equal(createRuntimeAuth({}), undefined);

  assert.equal(
    createRuntimeAuth({
      AUTH_MODE: 'disabled',
    }),
    undefined
  );
});

test('runtime authentication rejects invalid configuration', () => {
  assert.throws(
    () => createRuntimeAuth({
      AUTH_MODE: 'google',
      NODE_ENV: 'test',
    }),
    /Invalid configuration/
  );
});

test('runtime creates a development authentication service', () => {
  const auth = createRuntimeAuth({
    NODE_ENV: 'test',
    AUTH_MODE: 'google',
    SUPABASE_AUTH_URL:
      'https://abcdefghijklmnopqrst.supabase.co',
    SUPABASE_AUTH_PUBLISHABLE_KEY:
      'sb_publishable_test_configuration_only_123456',
    AUTH_ALLOWED_EMAILS:
      'student@example.com',
  });

  assert.ok(auth);
  assert.equal(typeof auth.begin, 'function');
  assert.equal(typeof auth.readSession, 'function');
  assert.equal(typeof auth.logout, 'function');

  auth.close();
});
