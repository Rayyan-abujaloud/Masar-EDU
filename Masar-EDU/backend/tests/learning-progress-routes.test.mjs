// HTTP fixtures use a real application auth service with a synthetic provider.
// No Google, Supabase, credentials or external network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { createApp } from '../build/app.js';
import { parseConfig } from '../build/config/env.js';
import { createAuthService } from '../build/modules/auth/service.js';
import { AuthProviderError } from '../build/modules/auth/provider.js';
import {
  applyLearningPatch, emptyLearningState, projectLearningSnapshot,
  LearningProgressUnavailableError,
} from '../build/database/learning-progress-contract.js';

const PATH = '/api/v1/auth/learning/progress';
const ID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const host = '127.0.0.1:3001';
const origin = 'http://127.0.0.1:5500';
const expectedHeader = 'x-masar-expected-user';
const chapter = (number, completed = true) => ({ kind: 'chapter', number, completed });
const lab = number => ({ kind: 'lab', number, completed: true });
const patch = (baseRevision, ...changes) => ({ baseRevision, changes });

function fixture() {
  const records = new Map();
  const calls = [];
  const state = { providerUnavailable: false, dbUnavailable: false, wrongResponse: false, malformedResponse: false };
  const response = (userId, current) => {
    const result = projectLearningSnapshot(userId, current);
    if (state.wrongResponse) result.userId = userId === ID_A ? ID_B : ID_A;
    if (state.malformedResponse) result.completedChapters = [2, 1];
    return { ...result, privateMask: 'secret-mask', privateEmail: 'private@example.invalid' };
  };
  const repository = {
    async read(userId) {
      calls.push({ method: 'read', userId });
      if (state.dbUnavailable) throw new Error('private DATABASE_URL error');
      return response(userId, records.get(userId) ?? emptyLearningState());
    },
    async update(userId, input) {
      calls.push({ method: 'update', userId, input });
      if (state.dbUnavailable) throw new LearningProgressUnavailableError();
      const next = applyLearningPatch(records.get(userId) ?? emptyLearningState(), input);
      records.set(userId, next);
      return response(userId, next);
    },
  };
  return { repository, calls, state };
}

async function setup(t, options = {}) {
  const f = fixture();
  const config = parseConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...options.config });
  const auth = createAuthService({
    async begin() {
      return {
        authorizationUrl: 'https://example.invalid/authorize',
        async complete(code) {
          const identity = Object.freeze({ id: code === 'b' ? ID_B : ID_A, email: code + '@example.invalid' });
          return {
            identity,
            async readIdentity() {
              if (f.state.providerUnavailable) throw new AuthProviderError('unavailable');
              return identity;
            },
            async signOut() {},
          };
        },
      };
    },
  });
  const session = async code => {
    const attempt = await auth.begin();
    return 'masar_auth_session=' + (await auth.complete(attempt.attemptId, code)).sessionId;
  };
  const cookieA = await session('a');
  const cookieB = await session('b');
  const app = await createApp(config, {
    ...(options.disabled ? {} : { auth }),
    ...(options.noRepository ? {} : { learningProgress: f.repository }),
    ...(options.database ? { database: options.database } : {}),
  });
  t.after(async () => { await app.close(); auth.close(); });
  return { app, cookieA, cookieB, ...f };
}

const headers = (cookie, user = ID_A, mutate = false) => ({
  host,
  ...(cookie ? { cookie } : {}),
  ...(user === null ? {} : { [expectedHeader]: user }),
  ...(mutate ? { origin, 'content-type': 'application/json', 'x-masar-auth': '1' } : {}),
});
const get = (app, cookie, user = ID_A, extra = {}, url = PATH) => app.inject({
  method: 'GET', url, headers: { ...headers(cookie, user), ...extra },
});
const update = (app, cookie, payload, user = ID_A, extra = {}, url = PATH) => app.inject({
  method: 'PATCH', url, headers: { ...headers(cookie, user, true), ...extra }, payload,
});

function assertError(response, status, code) {
  assert.equal(response.statusCode, status, response.body);
  const data = response.json();
  assert.deepEqual(Object.keys(data), ['error']);
  assert.equal(data.error.code, code);
  assert.equal(data.error.requestId, response.headers['x-request-id']);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.ok(!response.body.includes(ID_A) && !response.body.includes(ID_B));
  assert.ok(!response.body.includes('private') && !response.body.includes('secret'));
}

test('learning GET and PATCH require verified session and a configured repository', async t => {
  const { app, calls, cookieA } = await setup(t);
  assertError(await get(app, undefined), 401, 'UNAUTHORIZED');
  assertError(await update(app, undefined, patch(0, chapter(1))), 401, 'UNAUTHORIZED');
  assertError(await get(app, 'masar_auth_session=' + 'f'.repeat(64)), 401, 'UNAUTHORIZED');
  assertError(await get(app, cookieA, null), 400, 'VALIDATION_ERROR');
  assert.equal(calls.length, 0);
  const disabled = await setup(t, { disabled: true });
  assertError(await get(disabled.app, disabled.cookieA), 503, 'UNAVAILABLE');
  assert.equal(disabled.calls.length, 0);
  const noRepository = await setup(t, { noRepository: true });
  assertError(await get(noRepository.app, noRepository.cookieA), 503, 'UNAVAILABLE');
  assertError(await update(noRepository.app, noRepository.cookieA, patch(0, lab(1))), 503, 'UNAVAILABLE');
});

test('learning cookie swap and expected-user mismatch cannot access either repository', async t => {
  const { app, cookieA, cookieB, calls } = await setup(t);
  assertError(await get(app, cookieA, ID_B), 403, 'FORBIDDEN');
  assertError(await update(app, cookieB, patch(0, chapter(1)), ID_A), 403, 'FORBIDDEN');
  assertError(await get(app, cookieB, ID_A), 403, 'FORBIDDEN');
  assertError(await get(app, cookieA + '; ' + cookieB), 400, 'VALIDATION_ERROR');
  assert.equal(calls.length, 0);
});

test('learning fixed path rejects unexpected queries, header forms, GET bodies and methods', async t => {
  const { app, cookieA, calls } = await setup(t);
  for (const user of [ID_A.toUpperCase(), 'invalid', ID_A + ', ' + ID_A]) {
    assertError(await get(app, cookieA, user), 400, 'VALIDATION_ERROR');
  }
  assertError(await get(app, cookieA, ID_A, {}, PATH + '?userId=' + ID_A), 400, 'VALIDATION_ERROR');
  assertError(await update(app, cookieA, patch(0, lab(1)), ID_A, {}, PATH + '?x=1&x=2'), 400, 'VALIDATION_ERROR');
  const getBody = await app.inject({ method: 'GET', url: PATH, headers: { ...headers(cookieA), 'content-type': 'application/json' }, payload: '{}' });
  assertError(getBody, 400, 'VALIDATION_ERROR');
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'TRACE', 'HEAD']) {
    const result = await app.inject({ method, url: PATH, headers: headers(cookieA) });
    if (method === 'HEAD') assert.equal(result.statusCode, 405);
    else assertError(result, 405, 'METHOD_NOT_ALLOWED');
    assert.equal(result.headers.allow, 'GET, PATCH');
  }
  assert.equal(calls.length, 0);
});

test('learning rejects genuinely repeated raw expected-user headers over local HTTP', async t => {
  const { app, cookieA, calls } = await setup(t);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  const result = await new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1', port: address.port, path: PATH, method: 'GET',
      headers: ['Host', host, 'Cookie', cookieA, 'X-Masar-Expected-User', ID_A, 'x-masar-expected-user', ID_A],
    }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end();
  });
  assert.equal(result, 400);
  assert.equal(calls.length, 0);
});

test('learning mutations enforce origin, guard, JSON, strict bodies, and 4096 raw byte limit', async t => {
  const { app, cookieA, calls } = await setup(t);
  assertError(await update(app, cookieA, patch(0, lab(1)), ID_A, { origin: 'https://example.invalid' }), 403, 'FORBIDDEN');
  assertError(await update(app, cookieA, patch(0, lab(1)), ID_A, { 'x-masar-auth': '0' }), 403, 'FORBIDDEN');
  assertError(await update(app, cookieA, '{}', ID_A, { 'content-type': 'text/plain' }), 415, 'UNSUPPORTED_MEDIA_TYPE');
  for (const body of [
    {}, patch(-1, lab(1)), patch('0', lab(1)), patch(0), patch(0, chapter(8)),
    patch(0, { ...lab(1), completed: false }), patch(0, chapter(1), chapter(1, false)),
    patch(0, { ...chapter(2), number: '2' }), { ...patch(0, lab(1)), userId: ID_B },
    patch(0, { ...chapter(2), other: 'x' }), patch(0, ...Array.from({ length: 16 }, () => lab(1))),
  ]) assertError(await update(app, cookieA, body), 400, 'VALIDATION_ERROR');
  assertError(await update(app, cookieA, JSON.stringify(patch(0, lab(1))) + ' '.repeat(4097)), 413, 'PAYLOAD_TOO_LARGE');
  assert.equal(calls.length, 0);
});

test('learning requests expose only canonical snapshots, verify identity and return safe conflicts', async t => {
  const { app, cookieA, cookieB, calls } = await setup(t);
  const empty = { version: 1, userId: ID_A, revision: 0, completedChapters: [], passedLabs: [] };
  const first = await get(app, cookieA);
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.json(), empty);
  assert.equal(first.headers['cache-control'], 'no-store');
  const saved = await update(app, cookieA, patch(0, chapter(3), lab(8)));
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(saved.json(), { ...empty, revision: 1, completedChapters: [3], passedLabs: [8] });
  assertError(await update(app, cookieA, patch(0, chapter(3))), 409, 'CONFLICT');
  const unmarked = await update(app, cookieA, patch(1, chapter(3, false)));
  assert.equal(unmarked.statusCode, 200);
  assert.deepEqual(unmarked.json(), { ...empty, revision: 2, passedLabs: [8] });
  const b = await get(app, cookieB, ID_B);
  assert.equal(b.statusCode, 200);
  assert.deepEqual(b.json(), { ...empty, userId: ID_B });
  assert.equal(calls.at(-1).userId, ID_B);
  assert.ok(calls.slice(0, -1).every(call => call.userId === ID_A));
});

test('learning provider/DB outages and malformed repository results fail closed without identity exposure', async t => {
  const { app, cookieA, state, calls } = await setup(t);
  state.providerUnavailable = true;
  assertError(await get(app, cookieA), 503, 'UNAVAILABLE');
  assertError(await update(app, cookieA, patch(0, lab(1))), 503, 'UNAVAILABLE');
  assert.equal(calls.length, 0);
  state.providerUnavailable = false;
  state.dbUnavailable = true;
  assertError(await get(app, cookieA), 503, 'UNAVAILABLE');
  assertError(await update(app, cookieA, patch(0, lab(1))), 503, 'UNAVAILABLE');
  state.dbUnavailable = false;
  state.wrongResponse = true;
  assertError(await get(app, cookieA), 503, 'UNAVAILABLE');
  state.wrongResponse = false;
  state.malformedResponse = true;
  assertError(await get(app, cookieA), 503, 'UNAVAILABLE');
  state.malformedResponse = false;
  assert.equal((await get(app, cookieA)).statusCode, 200);
});

test('learning logout revokes further access and cloudSync is unavailable without a ready database', async t => {
  const { app, cookieA, calls } = await setup(t);
  assert.equal((await get(app, cookieA)).statusCode, 200);
  const out = await app.inject({
    method: 'POST', url: '/api/v1/auth/logout', headers: headers(cookieA, null, true), payload: {},
  });
  assert.equal(out.statusCode, 200);
  assertError(await get(app, cookieA), 401, 'UNAUTHORIZED');
  assertError(await update(app, cookieA, patch(0, lab(1))), 401, 'UNAUTHORIZED');
  assert.equal(calls.length, 1);
  const capabilities = await app.inject({ method: 'GET', url: '/api/v1/system/capabilities', headers: { host } });
  assert.equal(capabilities.json().cloudSync, false);
  const docs = await app.inject({ method: 'GET', url: '/docs/json', headers: { host } });
  assert.equal(docs.statusCode, 200);
  const endpoints = docs.json().paths[PATH];
  assert.ok(endpoints.get && endpoints.patch);
  assert.ok(!endpoints.post && !endpoints.head);
});

test('learning route retains sanitized rate-limit responses', async t => {
  const { app, cookieA } = await setup(t, { config: { RATE_LIMIT_MAX: '1' } });
  assert.equal((await get(app, cookieA)).statusCode, 200);
  assertError(await get(app, cookieA), 429, 'RATE_LIMITED');
});

test('cloudSync advertises the scoped pilot only with authentication, repository and ready database', async t => {
  let state = 'checking';
  const database = { start() {}, status: () => state, async close() {} };
  const capability = async app => {
    const result = await app.inject({ method: 'GET', url: '/api/v1/system/capabilities', headers: { host } });
    assert.equal(result.statusCode, 200);
    return result.json().cloudSync;
  };
  const full = await setup(t, { database });
  assert.equal(await capability(full.app), false);
  state = 'ready';
  assert.equal(await capability(full.app), true);
  const disabled = await setup(t, { database, disabled: true });
  assert.equal(await capability(disabled.app), false);
  const missing = await setup(t, { database, noRepository: true });
  assert.equal(await capability(missing.app), false);
  state = 'unavailable';
  assert.equal(await capability(full.app), false);
  state = 'ready';
  assert.equal(await capability(full.app), true);
});
