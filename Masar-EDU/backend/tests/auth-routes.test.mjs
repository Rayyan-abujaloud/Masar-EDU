import test from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../build/app.js';
import { parseConfig } from '../build/config/env.js';

import {
  createAuthService,
} from '../build/modules/auth/service.js';

import {
  AuthProviderError,
} from '../build/modules/auth/provider.js';

const PATH = '/api/v1/auth';

const config = parseConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
});

const identity = Object.freeze({
  id: '11111111-2222-4333-8444-555555555555',
  email: 'student@example.com',
});

const authorizationUrl =
  'https://example.invalid/authorize';

const hostHeaders = {
  host: '127.0.0.1:3001',
};

const mutationHeaders = {
  ...hostHeaders,
  origin: config.frontendOrigin,
  'content-type': 'application/json',
  'x-masar-auth': '1',
};

async function setup(t, options = {}) {
  let now = 1000;

  const state = {
    unavailable: false,
    logoutFails: false,
    completed: 0,
    signedOut: 0,
  };

  const provider = {
    async begin() {
      return {
        authorizationUrl,

        async complete(code) {
          state.completed++;

          if (code !== 'valid-code') {
            throw new AuthProviderError('denied');
          }

          return {
            identity,

            async readIdentity() {
              if (state.unavailable) {
                throw new AuthProviderError(
                  'unavailable'
                );
              }

              return identity;
            },

            async signOut() {
              state.signedOut++;

              if (state.logoutFails) {
                throw new Error(
                  'private provider failure'
                );
              }
            },
          };
        },
      };
    },
  };

  const auth = createAuthService(provider, {
    now: () => now,
  });

  const app = await createApp(config, {
    ...(options.disabled ? {} : { auth }),
    ...(options.profiles ? { profiles: options.profiles } : {}),
    ...(options.details ? { details: options.details } : {}),
  });

  t.after(() => app.close());

  return {
    app,
    state,
    advance: ms => {
      now += ms;
    },
  };
}

function get(app, path, cookie) {
  return app.inject({
    method: 'GET',
    url: PATH + path,
    headers: {
      ...hostHeaders,
      ...(cookie ? { cookie } : {}),
    },
  });
}

function post(app, path, cookie, overrides = {}) {
  return app.inject({
    method: 'POST',
    url: PATH + path,
    headers: {
      ...mutationHeaders,
      ...(cookie ? { cookie } : {}),
      ...overrides,
    },
    payload: {},
  });
}

function readCookie(response, name) {
  const raw = [response.headers['set-cookie']]
    .flat()
    .filter(Boolean);

  const value = raw.find(
    item => item.startsWith(name + '=')
  );

  assert.ok(value, `Missing cookie: ${name}`);

  return value;
}

async function start(app) {
  const response = await post(
    app,
    '/google/start'
  );

  assert.equal(response.statusCode, 200);

  return {
    response,
    cookie: readCookie(
      response,
      'masar_auth_attempt'
    ).split(';')[0],
  };
}

async function login(app) {
  const attempt = await start(app);

  const response = await get(
    app,
    '/callback?code=valid-code',
    attempt.cookie
  );

  assert.equal(response.statusCode, 303);

  assert.equal(
    response.headers.location,
    '/account/?auth=success'
  );

  return {
    response,
    attempt: attempt.cookie,
    cookie: readCookie(
      response,
      'masar_auth_session'
    ).split(';')[0],
  };
}

test('auth is disabled by default', async t => {
  const { app } = await setup(t, {
    disabled: true,
  });

  const session = await get(app, '/session');

  assert.equal(session.statusCode, 200);
  assert.deepEqual(session.json(), {
    status: 'disabled',
  });

  const begin = await post(
    app,
    '/google/start'
  );

  assert.equal(begin.statusCode, 503);
});

test('anonymous visitors remain guests', async t => {
  const { app } = await setup(t);

  const response = await get(
    app,
    '/session'
  );

  assert.deepEqual(response.json(), {
    status: 'guest',
  });
});

test('mutation requests require trusted origin and auth header', async t => {
  const { app } = await setup(t);

  for (const path of [
    '/google/start',
    '/logout',
  ]) {
    const foreign = await post(
      app,
      path,
      undefined,
      { origin: 'https://example.invalid' }
    );

    assert.equal(foreign.statusCode, 403);

    const missing = await app.inject({
      method: 'POST',
      url: PATH + path,
      headers: hostHeaders,
      payload: {},
    });

    assert.equal(missing.statusCode, 403);

    const invalid = await post(
      app,
      path,
      undefined,
      { 'x-masar-auth': '0' }
    );

    assert.equal(invalid.statusCode, 403);
  }
});

test('OAuth start returns only URL and protected attempt cookie', async t => {
  const { app } = await setup(t);

  const { response } = await start(app);

  assert.deepEqual(response.json(), {
    authorizationUrl,
  });

  const cookie = readCookie(
    response,
    'masar_auth_attempt'
  );

  assert.match(
    cookie,
    /^masar_auth_attempt=[a-f0-9]{64};/
  );

  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Path=\/api\/v1\/auth/i);
  assert.match(cookie, /Max-Age=300/i);

  assert.equal(
    response.headers['cache-control'],
    'no-store'
  );
});

test('valid callback creates verified session', async t => {
  const { app, state } = await setup(t);

  const result = await login(app);

  const sessionCookie = readCookie(
    result.response,
    'masar_auth_session'
  );

  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Lax/i);
  assert.match(sessionCookie, /Max-Age=28800/i);

  assert.match(
    readCookie(
      result.response,
      'masar_auth_attempt'
    ),
    /Max-Age=0/i
  );

  const session = await get(
    app,
    '/session',
    result.cookie
  );

  assert.deepEqual(session.json(), {
    status: 'authenticated',
    user: identity,
  });

  assert.equal(state.completed, 1);
});

test('callbacks without matching attempts and replays are rejected', async t => {
  const { app, state } = await setup(t);

  const missing = await get(
    app,
    '/callback?code=valid-code'
  );

  assert.equal(missing.statusCode, 303);

  assert.equal(
    missing.headers.location,
    '/account/?auth=error'
  );

  const loggedIn = await login(app);

  const replay = await get(
    app,
    '/callback?code=valid-code',
    loggedIn.attempt
  );

  assert.equal(replay.statusCode, 303);

  assert.equal(
    replay.headers.location,
    '/account/?auth=error'
  );

  assert.equal(state.completed, 1);
});

test('provider denial consumes the attempt without exposing details', async t => {
  const { app } = await setup(t);

  const attempt = await start(app);

  const denied = await get(
    app,
    '/callback?error=access_denied&error_description=private-detail',
    attempt.cookie
  );

  assert.equal(denied.statusCode, 303);

  assert.equal(
    denied.headers.location,
    '/account/?auth=error'
  );

  assert.ok(
    !denied.body.includes('private-detail')
  );

  const retry = await get(
    app,
    '/callback?code=valid-code',
    attempt.cookie
  );

  assert.equal(
    retry.headers.location,
    '/account/?auth=error'
  );
});

test('callback rejects unknown and duplicate query parameters', async t => {
  const { app } = await setup(t);

  for (const path of [
    '/callback?code=valid-code&next=https://example.invalid',
    '/callback?code=valid-code&code=another-code',
  ]) {
    const response = await get(app, path);

    assert.equal(response.statusCode, 400);
  }
});

test('provider outage is not reported as guest mode', async t => {
  const { app, state } = await setup(t);

  const loggedIn = await login(app);

  state.unavailable = true;

  const unavailable = await get(
    app,
    '/session',
    loggedIn.cookie
  );

  assert.equal(unavailable.statusCode, 503);

  state.unavailable = false;

  const recovered = await get(
    app,
    '/session',
    loggedIn.cookie
  );

  assert.equal(
    recovered.json().status,
    'authenticated'
  );
});

test('logout removes local session and cookies', async t => {
  const { app, state } = await setup(t);

  const loggedIn = await login(app);

  const response = await post(
    app,
    '/logout',
    loggedIn.cookie
  );

  assert.deepEqual(response.json(), {
    status: 'guest',
    revocation: 'confirmed',
  });

  assert.match(
    readCookie(response, 'masar_auth_session'),
    /Max-Age=0/i
  );

  assert.equal(state.signedOut, 1);

  const session = await get(
    app,
    '/session',
    loggedIn.cookie
  );

  assert.equal(session.json().status, 'guest');
});

test('local logout succeeds when provider revocation fails', async t => {
  const { app, state } = await setup(t);

  const loggedIn = await login(app);

  state.logoutFails = true;

  const response = await post(
    app,
    '/logout',
    loggedIn.cookie
  );

  assert.deepEqual(response.json(), {
    status: 'guest',
    revocation: 'unconfirmed',
  });

  assert.ok(
    !response.body.includes(
      'private provider failure'
    )
  );

  const session = await get(
    app,
    '/session',
    loggedIn.cookie
  );

  assert.equal(session.json().status, 'guest');
});

test('expired attempts and inactive sessions are rejected', async t => {
  const { app, advance } = await setup(t);

  const attempt = await start(app);

  advance(5 * 60 * 1000 + 1);

  const expired = await get(
    app,
    '/callback?code=valid-code',
    attempt.cookie
  );

  assert.equal(
    expired.headers.location,
    '/account/?auth=error'
  );

  const loggedIn = await login(app);

  advance(30 * 60 * 1000 + 1);

  const session = await get(
    app,
    '/session',
    loggedIn.cookie
  );

  assert.equal(session.json().status, 'guest');
});

test('system capabilities reflect configured authentication', async t => {
  const { app, state } = await setup(t);

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/system/capabilities',
    headers: hostHeaders,
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().authentication, true);
  assert.equal(response.json().cloudSync, false);
  assert.equal(response.json().remoteExecution, false);

  state.unavailable = true;

  const second = await app.inject({
    method: 'GET',
    url: '/api/v1/system/capabilities',
    headers: hostHeaders,
  });

  assert.equal(second.json().authentication, true);
});

function profileFixture() {
  const records = new Map();
  const calls = [];

  const state = {
    unavailable: false,
  };

  const repository = {
    async readOrCreate(userId) {
      calls.push({ method: 'read', userId });

      if (state.unavailable) {
        throw new Error('private database details');
      }

      if (!records.has(userId)) {
        records.set(userId, {
          userId,
          displayName: '',
          locale: 'ar',
          role: 'student',
          createdAt: '2026-12-21T00:00:00.000Z',
          updatedAt: '2026-12-21T00:00:00.000Z',
        });
      }

      return {
        ...records.get(userId),
        privateData: 'private-value',
      };
    },

    async update(userId, patch) {
      calls.push({ method: 'update', userId, patch });

      if (state.unavailable) {
        throw new Error('private database details');
      }

      const current = await repository.readOrCreate(
        userId
      );

      const updated = {
        ...current,
        ...patch,
      };

      records.set(userId, updated);

      return updated;
    },
  };

  return { repository, calls, state };
}

function patchProfile(
  app,
  cookie,
  payload,
  extraHeaders = {}
) {
  return app.inject({
    method: 'PATCH',
    url: PATH + '/profile',
    headers: {
      ...mutationHeaders,
      ...(cookie ? { cookie } : {}),
      ...extraHeaders,
    },
    payload,
  });
}

test('guest users cannot access or change student profiles', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  assert.equal(
    (await get(app, '/profile')).statusCode,
    401
  );

  assert.equal(
    (await patchProfile(app, undefined, {
      displayName: 'Blocked',
    })).statusCode,
    401
  );

  assert.equal(
    (await get(
      app,
      '/profile',
      'masar_auth_session=' + 'c'.repeat(64)
    )).statusCode,
    401
  );

  assert.equal(fixture.calls.length, 0);
});

test('profile access is unavailable when required services are disabled', async t => {
  const fixture = profileFixture();

  const disabled = await setup(t, {
    disabled: true,
    profiles: fixture.repository,
  });

  assert.equal(
    (await get(disabled.app, '/profile')).statusCode,
    503
  );

  const withoutDatabase = await setup(t);

  const loggedIn = await login(
    withoutDatabase.app
  );

  assert.equal(
    (await get(
      withoutDatabase.app,
      '/profile',
      loggedIn.cookie
    )).statusCode,
    503
  );

  assert.equal(fixture.calls.length, 0);
});

test('authenticated profile uses verified session identity and approved fields', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  const response = await get(
    app,
    '/profile',
    loggedIn.cookie
  );

  assert.equal(response.statusCode, 200);

  const { profile } = response.json();

  assert.equal(profile.userId, identity.id);
  assert.equal(profile.role, 'student');
  assert.equal(profile.locale, 'ar');

  assert.ok(
    !Object.hasOwn(profile, 'privateData')
  );

  assert.equal(
    fixture.calls[0].userId,
    identity.id
  );
});

test('profile updates allow only name and language with normalization', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  const response = await patchProfile(
    app,
    loggedIn.cookie,
    {
      displayName: ' Student Name ',
      locale: 'en',
    }
  );

  assert.equal(response.statusCode, 200);

  assert.equal(
    response.json().profile.displayName,
    'Student Name'
  );

  assert.equal(
    response.json().profile.locale,
    'en'
  );

  const fetched = await get(
    app,
    '/profile',
    loggedIn.cookie
  );

  assert.equal(
    fetched.json().profile.displayName,
    'Student Name'
  );

  assert.equal(
    fetched.json().profile.role,
    'student'
  );
});

test('profile rejects identity overrides, role escalation and invalid mutations', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  for (const payload of [
    {},
    { role: 'admin' },
    { userId: 'another-user' },
    { email: 'another@example.com' },
    { locale: 'invalid' },
    { displayName: 'x'.repeat(81) },
    { displayName: 123 },
    { displayName: 'invalid\nname' },
    { updatedAt: '2026-12-21' },
  ]) {
    const response = await patchProfile(
      app,
      loggedIn.cookie,
      payload
    );

    assert.equal(
      response.statusCode,
      400,
      JSON.stringify(payload)
    );
  }

  const foreign = await patchProfile(
    app,
    loggedIn.cookie,
    { displayName: 'Blocked' },
    { origin: 'https://example.invalid' }
  );

  assert.equal(foreign.statusCode, 403);

  const invalidHeader = await patchProfile(
    app,
    loggedIn.cookie,
    { displayName: 'Blocked' },
    { 'x-masar-auth': '0' }
  );

  assert.equal(invalidHeader.statusCode, 403);

  const query = await get(
    app,
    '/profile?userId=another-user',
    loggedIn.cookie
  );

  assert.equal(query.statusCode, 400);

  assert.equal(fixture.calls.length, 0);
});

test('provider outage prevents profile repository access', async t => {
  const fixture = profileFixture();

  const { app, state } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  state.unavailable = true;

  const response = await get(
    app,
    '/profile',
    loggedIn.cookie
  );

  assert.equal(response.statusCode, 503);
  assert.equal(fixture.calls.length, 0);
});

test('database outage returns sanitized profile errors', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  fixture.state.unavailable = true;

  for (const response of [
    await get(app, '/profile', loggedIn.cookie),
    await patchProfile(app, loggedIn.cookie, {
      displayName: 'Student',
    }),
  ]) {
    assert.equal(response.statusCode, 503);

    assert.ok(
      !response.body.includes('private database details')
    );
  }

  fixture.state.unavailable = false;

  assert.equal(
    (await get(
      app,
      '/profile',
      loggedIn.cookie
    )).statusCode,
    200
  );
});

test('logout revokes access to student profiles', async t => {
  const fixture = profileFixture();

  const { app } = await setup(t, {
    profiles: fixture.repository,
  });

  const loggedIn = await login(app);

  assert.equal(
    (await get(
      app,
      '/profile',
      loggedIn.cookie
    )).statusCode,
    200
  );

  const callsBefore = fixture.calls.length;

  const logout = await post(
    app,
    '/logout',
    loggedIn.cookie
  );

  assert.equal(logout.statusCode, 200);

  assert.equal(
    (await get(
      app,
      '/profile',
      loggedIn.cookie
    )).statusCode,
    401
  );

  assert.equal(
    (await patchProfile(
      app,
      loggedIn.cookie,
      { displayName: 'Blocked' }
    )).statusCode,
    401
  );

  assert.equal(
    fixture.calls.length,
    callsBefore
  );
});


function detailsFixture() {
  const calls = [];
  const state = { unavailable: false };
  let details = {
    userId: identity.id, university: null, major: null, bio: null, learningGoal: null,
    academicYear: null, weeklyGoalMinutes: null, programmingLevel: null, learningFormat: null,
    preferredLanguages: [], createdAt: '2026-12-23T00:00:00.000Z',
    updatedAt: '2026-12-23T00:00:00.000Z',
  };
  const repository = {
    async readOrCreate(userId) {
      calls.push({ userId, method: 'read' });
      if (state.unavailable) throw new Error('private database error');
      return { ...details, secret: 'hidden' };
    },
    async update(userId, patch) {
      calls.push({ userId, patch, method: 'update' });
      if (state.unavailable) throw new Error('private database error');
      details = { ...details, ...patch };
      return { ...details, secret: 'hidden' };
    },
  };
  return { calls, state, repository };
}

function patchDetails(app, cookie, payload, headers = {}) {
  return app.inject({
    method: 'PATCH', url: PATH + '/profile/details',
    headers: { ...mutationHeaders, ...(cookie ? { cookie } : {}), ...headers },
    payload,
  });
}

test('academic details require verified identity; disabled and unavailable services fail closed', async t => {
  const fixture = detailsFixture();
  const { app, state } = await setup(t, { details: fixture.repository });
  assert.equal((await get(app, '/profile/details')).statusCode, 401);
  assert.equal((await patchDetails(app, undefined, { major: 'Blocked' })).statusCode, 401);
  const disabled = await setup(t, { disabled: true, details: fixture.repository });
  assert.equal((await get(disabled.app, '/profile/details')).statusCode, 503);
  const missing = await setup(t);
  const missingLogin = await login(missing.app);
  assert.equal((await get(missing.app, '/profile/details', missingLogin.cookie)).statusCode, 503);
  const loggedIn = await login(app);
  state.unavailable = true;
  assert.equal((await get(app, '/profile/details', loggedIn.cookie)).statusCode, 503);
  assert.equal(fixture.calls.length, 0);
});

test('academic details expose only approved fields and normalize updates', async t => {
  const fixture = detailsFixture();
  const { app } = await setup(t, { details: fixture.repository });
  const { cookie } = await login(app);
  const response = await get(app, '/profile/details', cookie);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().details.userId, identity.id);
  assert.equal(response.json().details.university, null);
  assert.equal(Object.hasOwn(response.json().details, 'secret'), false);
  const change = await patchDetails(app, cookie, {
    university: ' جامعة تجريبية ', major: 'Computer Science', academicYear: 2,
    weeklyGoalMinutes: 240, bio: ' ', preferredLanguages: ['java', 'python', 'java'],
    programmingLevel: 'beginner', learningFormat: 'practice',
  });
  assert.equal(change.statusCode, 200);
  assert.equal(change.json().details.university, 'جامعة تجريبية');
  assert.equal(change.json().details.bio, null);
  assert.deepEqual(change.json().details.preferredLanguages, ['java', 'python']);
  assert.equal(fixture.calls[1].userId, identity.id);
  const cleared = await patchDetails(app, cookie, { university: null, preferredLanguages: [] });
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.json().details.university, null);
  assert.equal(cleared.json().details.major, 'Computer Science');
  assert.deepEqual(cleared.json().details.preferredLanguages, []);
});

test('academic details reject unsupported fields, invalid values and untrusted mutations', async t => {
  const fixture = detailsFixture();
  const { app } = await setup(t, { details: fixture.repository });
  const { cookie } = await login(app);
  for (const payload of [
    {}, { userId: identity.id }, { role: 'admin' }, { email: 'a@b.invalid' },
    { updatedAt: '2026-12-23' }, { university: 2 }, { university: 'x'.repeat(121) },
    { bio: 'bad\ntext' }, { academicYear: 0 }, { academicYear: '2' },
    { weeklyGoalMinutes: -1 }, { weeklyGoalMinutes: 10081 }, { weeklyGoalMinutes: 1.5 },
    { programmingLevel: 'expert' }, { learningFormat: 'invalid' },
    { preferredLanguages: ['unknown'] }, { preferredLanguages: [null] },
    { preferredLanguages: null }, { preferredLanguages: Array(13).fill('java') },
  ]) assert.equal((await patchDetails(app, cookie, payload)).statusCode, 400, JSON.stringify(payload));
  assert.equal((await patchDetails(app, cookie, { major: 'Blocked' }, { origin: 'https://example.invalid' })).statusCode, 403);
  assert.equal((await patchDetails(app, cookie, { major: 'Blocked' }, { 'x-masar-auth': '0' })).statusCode, 403);
  assert.equal((await get(app, '/profile/details?userId=other', cookie)).statusCode, 400);
  assert.equal(fixture.calls.length, 0);
});

test('academic details sanitize database outages and deny access after logout', async t => {
  const fixture = detailsFixture();
  const { app } = await setup(t, { details: fixture.repository });
  const { cookie } = await login(app);
  fixture.state.unavailable = true;
  for (const response of [await get(app, '/profile/details', cookie), await patchDetails(app, cookie, { major: 'Test' })]) {
    assert.equal(response.statusCode, 503);
    assert.ok(!response.body.includes('private database error'));
  }
  fixture.state.unavailable = false;
  assert.equal((await get(app, '/profile/details', cookie)).statusCode, 200);
  assert.equal((await post(app, '/logout', cookie)).statusCode, 200);
  const count = fixture.calls.length;
  assert.equal((await get(app, '/profile/details', cookie)).statusCode, 401);
  assert.equal((await patchDetails(app, cookie, { major: 'Blocked' })).statusCode, 401);
  assert.equal(fixture.calls.length, count);
});
