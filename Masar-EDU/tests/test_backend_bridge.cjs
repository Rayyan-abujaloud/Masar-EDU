'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createBackendBridge } = require('../backend-bridge.cjs');
async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return server.address().port;
}
async function gateway(t, upstreamPort, options = {}) {
  const bridge = createBackendBridge({ port: upstreamPort, ...options });
  const port = await listen(t, (req, res) => {
    if (!bridge(req, res, new URL(req.url, 'http://localhost').pathname)) { res.writeHead(200); res.end('legacy'); }
  });
  return `http://127.0.0.1:${port}`;
}
const route = '/api/v1/system/status';
test('fixed bridge forwards only JSON GET, no credentials or arbitrary path', async t => {
  let received;
  const upstream = await listen(t, (req, res) => { received = { url: req.url, headers: req.headers }; res.writeHead(200, { 'content-type': 'application/json', 'x-request-id': 'remote-id' }); res.end('{"status":"ok"}'); });
  const base = await gateway(t, upstream);
  const response = await fetch(base + route, { headers: { authorization: 'secret', cookie: 'x=y' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-request-id'), 'remote-id');
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.equal(received.url, route);
  assert.equal(received.headers.authorization, undefined);
  assert.equal(received.headers.cookie, undefined);
  assert.equal(await (await fetch(base + '/api/studio/status')).text(), 'legacy');
});
test('reject writes, queries and foreign origins', async t => {
  const upstream = await listen(t, () => assert.fail('must not forward'));
  const base = await gateway(t, upstream);
  assert.equal((await fetch(base + route, { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + route + '?x=1')).status, 400);
  assert.equal((await fetch(base + route, { headers: { origin: 'https://example.com' } })).status, 403);
});
test('offline backend returns 503, unrelated local routes remain usable', async t => {
  const upstream = http.createServer();
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const port = upstream.address().port;
  await new Promise(resolve => upstream.close(resolve));
  const base = await gateway(t, port);
  const response = await fetch(base + route);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'BACKEND_UNAVAILABLE');
  assert.equal(await (await fetch(base + '/')).text(), 'legacy');
});
test('timeout and oversized/invalid upstream responses fail safely', async t => {
  let mode = 'timeout';
  const upstream = await listen(t, (_req, res) => {
    if (mode === 'timeout') return;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(mode === 'large' ? JSON.stringify({ value: 'x'.repeat(200) }) : 'not-json');
  });
  const base = await gateway(t, upstream, { timeoutMs: 100, maxBytes: 128 });
  for (const value of ['timeout', 'large', 'invalid']) { mode = value; assert.equal((await fetch(base + route)).status, 503); }
});
test('preserves real upstream readiness status', async t => {
  const upstream = await listen(t, (_req, res) => { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"status":"not_ready"}'); });
  const base = await gateway(t, upstream);
  const response = await fetch(base + '/health/ready');
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'not_ready' });
});
