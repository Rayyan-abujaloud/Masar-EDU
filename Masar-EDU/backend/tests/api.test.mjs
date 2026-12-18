import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../build/app.js';
import { parseConfig } from '../build/config/env.js';
const config = (extra = {}) => parseConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...extra });
const headers = { host: '127.0.0.1:3001' };
const get = (app, url, extra = {}) => app.inject({ method: 'GET', url, headers: { ...headers, ...extra } });
async function withApp(t, cfg = config(), options = {}) {
  const app = await createApp(cfg, options);
  t.after(() => app.close());
  return app;
}
test('all five real system endpoints', async t => {
  const app = await withApp(t);
  assert.deepEqual((await get(app, '/health/live')).json(), { status: 'ok' });
  assert.equal((await get(app, '/health/ready')).json().status, 'ready');
  const status = await get(app, '/api/v1/system/status');
  assert.equal(status.statusCode, 200);
  assert.ok(Number.isInteger(status.json().uptimeSeconds));
  assert.deepEqual((await get(app, '/api/v1/system/version')).json(), { application: 'Masar EDU', version: '2.16.0', apiVersion: 'v1' });
  assert.deepEqual((await get(app, '/api/v1/system/capabilities')).json(), { backend: true, database: false, authentication: false, cloudSync: false, remoteExecution: false });
});
test('readiness false produces 503 but liveness stays 200', async t => {
  const app = await withApp(t, config(), { isReady: () => false });
  assert.equal((await get(app, '/health/live')).statusCode, 200);
  const response = await get(app, '/health/ready');
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().status, 'not_ready');
});
test('404, invalid query, forbidden host and origin use safe errors', async t => {
  const app = await withApp(t);
  for (const [url, additional, code, errorCode] of [
    ['/api/v1/unknown', {}, 404, 'NOT_FOUND'],
    ['/api/v1/system/status?unexpected=secret', {}, 400, 'VALIDATION_ERROR'],
    ['/api/v1/system/status', { host: 'example.com' }, 403, 'FORBIDDEN'],
    ['/api/v1/system/status', { origin: 'https://example.com' }, 403, 'FORBIDDEN'],
  ]) {
    const response = await get(app, url, additional);
    assert.equal(response.statusCode, code);
    assert.equal(response.json().error.code, errorCode);
    assert.equal(response.json().error.requestId, response.headers['x-request-id']);
    assert.ok(!response.body.includes('secret'));
  }
});
test('unique generated request IDs and defensive headers', async t => {
  const app = await withApp(t);
  const a = await get(app, '/api/v1/system/status', { 'x-request-id': 'untrusted' });
  const b = await get(app, '/api/v1/system/status');
  assert.notEqual(a.headers['x-request-id'], 'untrusted');
  assert.notEqual(a.headers['x-request-id'], b.headers['x-request-id']);
  assert.equal(a.headers['cache-control'], 'no-store');
  assert.equal(a.headers['x-content-type-options'], 'nosniff');
  assert.ok(a.headers['content-security-policy']);
});
test('rate limiting returns safe 429 and health remains available', async t => {
  const app = await withApp(t, config({ RATE_LIMIT_MAX: '1' }));
  assert.equal((await get(app, '/api/v1/system/status')).statusCode, 200);
  const denied = await get(app, '/api/v1/system/status');
  assert.equal(denied.statusCode, 429);
  assert.equal(denied.json().error.code, 'RATE_LIMITED');
  assert.equal((await get(app, '/health/live')).statusCode, 200);
});
test('OpenAPI includes real routes; docs off in production', async t => {
  const app = await withApp(t);
  const response = await get(app, '/docs/json');
  assert.equal(response.statusCode, 200);
  const schema = response.json();
  for (const path of ['/health/live', '/health/ready', '/api/v1/system/status', '/api/v1/system/version', '/api/v1/system/capabilities']) assert.ok(schema.paths[path].get);
  const ui = await get(app, '/docs/');
  assert.equal(ui.statusCode, 200);
  assert.match(ui.headers['content-type'], /text\/html/);
  const prod = await withApp(t, config({ NODE_ENV: 'production' }));
  assert.equal((await get(prod, '/docs/json')).statusCode, 404);
});

test('database readiness distinguishes configured outage and recovery; liveness stays up', async t => {
  let dbStatus = 'checking', closed = 0, started = 0;
  const app = await withApp(t, config(), { database: { start() { started++; }, status: () => dbStatus, async close() { closed++; } } });
  const first = await get(app, '/health/ready');
  assert.equal(first.statusCode, 503); assert.equal(first.json().checks.database, 'checking');
  dbStatus = 'unavailable'; assert.equal((await get(app, '/health/ready')).json().checks.database, 'unavailable');
  assert.equal((await get(app, '/health/live')).statusCode, 200);
  assert.equal((await get(app, '/api/v1/system/capabilities')).json().database, true);
  dbStatus = 'ready'; assert.equal((await get(app, '/health/ready')).statusCode, 200);
  assert.equal((await get(app, '/health/ready')).json().checks.database, 'ready');
  assert.equal(started, 1); t.after(() => assert.equal(closed, 1));
});
