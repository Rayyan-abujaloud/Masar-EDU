const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('../dist/auth-client.js');

const id = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const user = {id, email:'student@example.invalid'};
const stamp = '2026-12-21T00:00:00.000Z';
const profile = {userId:id, displayName:'', locale:'ar', role:'student',
  createdAt:stamp, updatedAt:stamp};
const url = 'https://abcdefghijklmnopqrst.supabase.co/auth/v1/authorize?' +
  new URLSearchParams({provider:'google', redirect_to:'http://127.0.0.1:5500/api/v1/auth/callback',
    code_challenge:'test', code_challenge_method:'s256'});
function fixture(payload, status = 200) {
  const calls = [];
  const api = createClient(async (path, options) => {
    calls.push({path, options});
    return {ok:status >= 200 && status < 300, status, json:async () => payload};
  });
  return {api, calls};
}

test('client is inert until called and exposes only fixed operations', () => {
  const {api,calls} = fixture({});
  assert.ok(Object.isFrozen(api));
  assert.deepEqual(Object.keys(api).sort(), ['getProfile','getSession','logout','startGoogle','updateProfile']);
  assert.equal(calls.length, 0);
});
test('verified, guest and disabled sessions expose only approved fields', async () => {
  for (const status of ['guest','disabled']) {
    assert.deepEqual(await fixture({status,user}).api.getSession(), {status});
  }
  const {api,calls} = fixture({status:'authenticated',user:{...user,token:'private'},token:'private'});
  assert.deepEqual(await api.getSession(), {status:'authenticated',user});
  assert.equal(calls[0].path, '/api/v1/auth/session');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.redirect, 'error');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
  assert.equal(calls[0].options.body, undefined);
});
test('unknown or malformed sessions fail closed', async () => {
  for (const data of [null, [], {}, {status:'unknown'}, {status:'authenticated'},
    {status:'authenticated',user:{...user,id:'wrong'}},
    {status:'authenticated',user:{...user,email:''}}]) {
    await assert.rejects(fixture(data).api.getSession(), /Invalid authentication response/);
  }
});
test('Google start checks destination and sends only approved credentials and headers', async () => {
  const {api,calls} = fixture({authorizationUrl:url});
  assert.equal(await api.startGoogle(), url);
  assert.equal(calls[0].path, '/api/v1/auth/google/start');
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(calls[0].options.headers, {'Content-Type':'application/json','X-Masar-Auth':'1'});
  assert.equal(calls[0].options.body, '{}');
  for (const value of [null, 'https://example.invalid/', url.replace('https:', 'http:'),
    url.replace('abcdefghijklmnopqrst.supabase.co', 'evil@abcdefghijklmnopqrst.supabase.co'),
    url + '#bad', url + '&provider=google', url + '&redirect_to=http://example.invalid',
    url.replace('/auth/v1/authorize', '/auth/v1/token'),
    url.replace('127.0.0.1', 'localhost')]) {
    await assert.rejects(fixture({authorizationUrl:value}).api.startGoogle(), /Invalid authentication response/);
  }
});
test('profile reads require verified identity and return only permitted data', async () => {
  const {api,calls} = fixture({profile:{...profile,private:'secret'}});
  assert.deepEqual(await api.getProfile(id), profile);
  assert.equal(calls[0].path, '/api/v1/auth/profile');
  assert.equal(calls[0].options.method, 'GET');
  await assert.rejects(api.getProfile('invalid'), /Invalid profile identity/);
  assert.equal(calls.length, 1);
  for (const p of [{...profile,userId:other}, {...profile,role:'admin'}, {...profile,displayName:'x'.repeat(81)},
    {...profile,displayName:'bad\nname'}, {...profile,locale:'fr'}, {...profile,updatedAt:'invalid'}]) {
    await assert.rejects(fixture({profile:p}).api.getProfile(id), /Invalid authentication response/);
  }
});
test('updates normalize name and allow exactly name and language, never identity or role', async () => {
  const updated = {...profile,displayName:'طالب',locale:'en'};
  const {api,calls} = fixture({profile:updated});
  assert.deepEqual(await api.updateProfile(id,{displayName:'  طالب  ',locale:'en'}), updated);
  assert.equal(calls[0].path, '/api/v1/auth/profile');
  assert.equal(calls[0].options.method, 'PATCH');
  assert.deepEqual(JSON.parse(calls[0].options.body), {displayName:'طالب',locale:'en'});
  await api.updateProfile(id,{locale:'ar'});
  assert.deepEqual(JSON.parse(calls[1].options.body), {locale:'ar'});
  await api.updateProfile(id,{displayName:''});
  assert.deepEqual(JSON.parse(calls[2].options.body), {displayName:''});
  for (const patch of [null, [], {}, {role:'admin'}, {userId:other}, {email:'x@y.com'},
    {displayName:1}, {displayName:'x'.repeat(81)}, {displayName:'bad\nname'}, {locale:'fr'}, {updatedAt:stamp}]) {
    await assert.rejects(api.updateProfile(id,patch), /Invalid profile update/);
  }
  assert.equal(calls.length, 3);
});
test('sign-out validates revocation without exposing raw response data', async () => {
  for (const revocation of ['confirmed','unconfirmed','not_applicable']) {
    const {api,calls} = fixture({status:'guest', revocation, private:'secret'});
    assert.deepEqual(await api.logout(), {status:'guest',revocation});
    assert.equal(calls[0].path, '/api/v1/auth/logout');
    assert.equal(calls[0].options.body, '{}');
  }
  await assert.rejects(fixture({status:'guest'}).api.logout(), /Invalid authentication response/);
  await assert.rejects(fixture({status:'authenticated',revocation:'confirmed'}).api.logout(), /Invalid authentication response/);
});
test('HTTP, network and JSON failures are never reported as verified or guest', async () => {
  for (const status of [400,401,403,429,503]) {
    const {api} = fixture({message:'private provider error'},status);
    await assert.rejects(api.getSession(), error => error.status === status && !error.message.includes('private'));
  }
  const offline = createClient(async () => { throw new Error('private network detail'); });
  await assert.rejects(offline.getSession(), /^Error: Authentication service unavailable$/);
  const malformed = createClient(async () => ({ok:true,json:async () => {throw new Error('private response');}}));
  await assert.rejects(malformed.getSession(), /^Error: Invalid authentication response$/);
});
