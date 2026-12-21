import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthService } from '../build/modules/auth/service.js';
import { AuthProviderError } from '../build/modules/auth/provider.js';

const identity = Object.freeze({
  id: '11111111-1111-4111-8111-111111111111',
  email: 'student@example.com',
});

function fixture(options = {}, behavior = {}) {
  const calls = { complete: 0, read: 0, logout: 0 };

  const providerSession = {
    identity,

    async readIdentity() {
      calls.read++;
      return behavior.read ? behavior.read() : identity;
    },

    async signOut() {
      calls.logout++;
      if (behavior.logout) await behavior.logout();
    },
  };

  const provider = {
    async begin() {
      return {
        authorizationUrl: 'https://example.test/oauth',
        async complete() {
          calls.complete++;
          if (behavior.complete) await behavior.complete();
          return providerSession;
        },
      };
    },
  };

  return {
    service: createAuthService(provider, options),
    calls,
  };
}

async function login(service) {
  const attempt = await service.begin();

  return service.complete(
    attempt.attemptId,
    'fixture-auth-code'
  );
}

test('OAuth attempts are consumed exactly once', async () => {
  const { service, calls } = fixture();
  const attempt = await service.begin();

  const session = await service.complete(attempt.attemptId, 'code');

  assert.deepEqual(session.identity, identity);

  await assert.rejects(
    service.complete(attempt.attemptId, 'code'),
    { kind: 'denied' }
  );

  assert.equal(calls.complete, 1);
  service.close();
});

test('expired OAuth attempts cannot create sessions', async () => {
  let time = 0;
  const { service, calls } = fixture({ now: () => time });
  const attempt = await service.begin();

  time = 5 * 60_000;

  await assert.rejects(
    service.complete(attempt.attemptId, 'code'),
    { kind: 'denied' }
  );

  assert.equal(calls.complete, 0);
  service.close();
});

test('concurrent session checks share one provider request', async () => {
  const { service, calls } = fixture();
  const { sessionId } = await login(service);

  const results = await Promise.all([
    service.readSession(sessionId),
    service.readSession(sessionId),
    service.readSession(sessionId),
  ]);

  assert.deepEqual(results, [identity, identity, identity]);
  assert.equal(calls.read, 1);

  service.close();
});

test('provider outages do not silently become guest sessions', async () => {
  let offline = true;

  const { service } = fixture({}, {
    read() {
      if (offline) throw new AuthProviderError('unavailable');
      return identity;
    },
  });

  const { sessionId } = await login(service);

  await assert.rejects(
    service.readSession(sessionId),
    { kind: 'unavailable' }
  );

  offline = false;

  assert.deepEqual(
    await service.readSession(sessionId),
    identity
  );

  service.close();
});

test('provider-denied sessions are removed', async () => {
  const { service } = fixture({}, {
    read() {
      throw new AuthProviderError('denied');
    },
  });

  const { sessionId } = await login(service);

  assert.equal(await service.readSession(sessionId), null);
  assert.equal(await service.readSession(sessionId), null);

  service.close();
});

test('logout removes local access even if upstream logout fails', async () => {
  const { service, calls } = fixture({}, {
    logout() {
      throw new AuthProviderError('unavailable');
    },
  });

  const { sessionId } = await login(service);

  assert.equal(await service.logout(sessionId), 'unconfirmed');
  assert.equal(await service.readSession(sessionId), null);
  assert.equal(await service.logout(sessionId), 'not_applicable');
  assert.equal(calls.logout, 1);

  service.close();
});

test('in-flight identity checks cannot restore a logged-out session', async () => {
  let resolveIdentity;

  const delayed = new Promise(resolve => {
    resolveIdentity = resolve;
  });

  const { service } = fixture({}, {
    read: () => delayed,
  });

  const { sessionId } = await login(service);

  const pending = service.readSession(sessionId);
  const logout = service.logout(sessionId);

  assert.equal(await service.readSession(sessionId), null);

  resolveIdentity(identity);

  assert.equal(await pending, null);
  assert.equal(await logout, 'confirmed');

  service.close();
});

test('capacity rejection signs out the unused provider session', async () => {
  const { service, calls } = fixture({ maxSessions: 1 });

  await login(service);

  await assert.rejects(
    login(service),
    { name: 'AuthStoreCapacityError' }
  );

  assert.equal(calls.logout, 1);

  service.close();
});

test('closing service prevents pending callbacks creating sessions', async () => {
  let release;

  const delay = new Promise(resolve => {
    release = resolve;
  });

  const { service, calls } = fixture({}, {
    complete: () => delay,
  });

  const attempt = await service.begin();

  const pending = service.complete(
    attempt.attemptId,
    'fixture-auth-code'
  );

  const rejected = assert.rejects(
    pending,
    { kind: 'unavailable' }
  );

  service.close();
  release();

  await rejected;

  assert.equal(calls.logout, 1);

  await assert.rejects(
    service.begin(),
    { kind: 'unavailable' }
  );
});
