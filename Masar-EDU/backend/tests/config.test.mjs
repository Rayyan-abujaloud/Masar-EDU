import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../build/config/env.js';

test('safe local defaults and frozen config', () => {
  const c = parseConfig({});
  assert.equal(c.host, '127.0.0.1');
  assert.equal(c.port, 3001);
  assert.equal(c.docs, true);
  assert.equal(Object.isFrozen(c), true);
});
test('invalid configuration fails without leaking values', () => {
  for (const env of [{ PORT: 'bad-secret' }, { PORT: '0' }, { PORT: '3001x' }, { HOST: '192.168.1.10' }, { LOG_LEVEL: 'invalid' }, { RATE_LIMIT_MAX: '0' }, { ENABLE_API_DOCS: '1' }, { FRONTEND_ORIGIN: 'https://example.com' }, { NODE_ENV: 'staging' }]) {
    assert.throws(() => parseConfig(env), /^Error: Invalid configuration: [A-Z_]+$/);
  }
});
test('container binding explicit; production remains local and docs off', () => {
  assert.throws(() => parseConfig({ HOST: '0.0.0.0' }));
  assert.equal(parseConfig({ HOST: '0.0.0.0', ALLOW_CONTAINER_BIND: 'true' }).host, '0.0.0.0');
  assert.throws(() => parseConfig({ NODE_ENV: 'production', HOST: '0.0.0.0', ALLOW_CONTAINER_BIND: 'true' }));
  assert.equal(parseConfig({ NODE_ENV: 'production' }).docs, false);
  assert.throws(() => parseConfig({ NODE_ENV: 'production', ENABLE_API_DOCS: 'true' }));
});
