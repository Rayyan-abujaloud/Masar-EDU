import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createExpiringStore,
  AuthStoreCapacityError,
} from '../build/modules/auth/session-store.js';

test('store generates unique random session identifiers', () => {
  const store = createExpiringStore({ ttlMs: 1000, maxEntries: 10 });

  const first = store.create({ user: 1 });
  const second = store.create({ user: 2 });

  assert.match(first, /^[a-f0-9]{64}$/);
  assert.match(second, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.deepEqual(store.get(first), { user: 1 });
});

test('OAuth attempts can only be consumed once', () => {
  const store = createExpiringStore({ ttlMs: 1000, maxEntries: 10 });
  const id = store.create({ verifier: 'test' });

  assert.deepEqual(store.take(id), { verifier: 'test' });
  assert.equal(store.take(id), undefined);
  assert.equal(store.size(), 0);
});

test('absolute expiration cannot be extended by activity', () => {
  let time = 0;
  const store = createExpiringStore({
    ttlMs: 1000,
    idleMs: 500,
    maxEntries: 10,
    now: () => time,
  });

  const id = store.create({ user: 1 });

  time = 400;
  assert.ok(store.get(id));

  time = 800;
  assert.ok(store.get(id));

  time = 1000;
  assert.equal(store.get(id), undefined);
});

test('inactive sessions expire', () => {
  let time = 0;
  const store = createExpiringStore({
    ttlMs: 1000,
    idleMs: 300,
    maxEntries: 10,
    now: () => time,
  });

  const id = store.create({ user: 1 });
  time = 300;

  assert.equal(store.get(id), undefined);
  assert.equal(store.size(), 0);
});

test('store capacity is bounded and expired entries are reclaimed', () => {
  let time = 0;
  const store = createExpiringStore({
    ttlMs: 1000,
    maxEntries: 1,
    now: () => time,
  });

  const id = store.create({ user: 1 });

  assert.throws(
    () => store.create({ user: 2 }),
    AuthStoreCapacityError
  );

  assert.ok(store.get(id));

  time = 1000;
  assert.ok(store.create({ user: 2 }));
  assert.equal(store.size(), 1);
});

test('logout and shutdown remove sessions', () => {
  const store = createExpiringStore({ ttlMs: 1000, maxEntries: 10 });

  const first = store.create({ user: 1 });
  const second = store.create({ user: 2 });

  assert.equal(store.delete(first), true);
  assert.equal(store.get(first), undefined);

  store.clear();

  assert.equal(store.get(second), undefined);
  assert.equal(store.size(), 0);
});

test('invalid identifiers and store configurations are rejected', () => {
  const store = createExpiringStore({ ttlMs: 1000, maxEntries: 10 });

  assert.equal(store.get('invalid'), undefined);
  assert.equal(store.take('invalid'), undefined);

  assert.throws(() => createExpiringStore({
    ttlMs: 0,
    maxEntries: 10,
  }));

  assert.throws(() => createExpiringStore({
    ttlMs: 1000,
    maxEntries: 0,
  }));

  assert.throws(() => createExpiringStore({
    ttlMs: 1000,
    idleMs: 2000,
    maxEntries: 10,
  }));
});
