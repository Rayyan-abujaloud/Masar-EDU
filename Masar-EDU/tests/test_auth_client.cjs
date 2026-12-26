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
  assert.deepEqual(Object.keys(api).sort(), ['exportAccountData','getLearningProgress','getProfile','getProfileDetails','getSession','logout','startGoogle','updateLearningProgress','updateProfile','updateProfileDetails']);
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

const details = {userId:id, university:null, major:null, bio:null, learningGoal:null,
  academicYear:null, weeklyGoalMinutes:null, programmingLevel:null, learningFormat:null,
  preferredLanguages:[], createdAt:stamp, updatedAt:stamp};

test('academic details use fixed paths and verified identity; private response fields are dropped', async () => {
  const {api,calls} = fixture({details:{...details,secret:'private'}});
  assert.deepEqual(await api.getProfileDetails(id),details);
  assert.equal(calls[0].path, '/api/v1/auth/profile/details');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'same-origin');
  await assert.rejects(api.getProfileDetails('invalid'), /Invalid profile identity/);
  assert.equal(calls.length, 1);
  for (const value of [
    {...details,userId:other}, {...details,academicYear:'1'}, {...details,bio:'bad\ntext'},
    {...details,weeklyGoalMinutes:-1}, {...details,preferredLanguages:['java','java']},
    {...details,preferredLanguages:['unknown']}, {...details,university:' padded '},
    {...details,learningFormat:'invalid'}, {...details,major:undefined}, {...details,createdAt:'invalid'},
  ]) await assert.rejects(fixture({details:value}).api.getProfileDetails(id), /Invalid authentication response/);
});

test('academic updates normalize optional fields, preserve zero and reject identity or role overrides', async () => {
  const {api,calls} = fixture({details});
  await api.updateProfileDetails(id,{ university:' جامعة ', bio:' ', weeklyGoalMinutes:0,
    academicYear:null, preferredLanguages:['java','java','python'] });
  assert.equal(calls[0].path,'/api/v1/auth/profile/details');
  assert.equal(calls[0].options.method,'PATCH');
  assert.deepEqual(calls[0].options.headers,{'Content-Type':'application/json','X-Masar-Auth':'1'});
  assert.deepEqual(JSON.parse(calls[0].options.body),{university:'جامعة',bio:null,weeklyGoalMinutes:0,
    academicYear:null,preferredLanguages:['java','python']});
  for (const value of [null,[],{}, {userId:other}, {role:'admin'}, {createdAt:stamp},
    {academicYear:0}, {weeklyGoalMinutes:'12'}, {preferredLanguages:[null]},
    {major:'x'.repeat(121)}, {bio:'bad\ntext'}, {learningFormat:'unknown'}]) {
    await assert.rejects(api.updateProfileDetails(id,value), /Invalid academic profile update/);
  }
  assert.equal(calls.length,1);
  for (const status of [401,403,429,503]) {
    await assert.rejects(fixture({error:'private'},status).api.getProfileDetails(id), error => error.status === status);
  }
});


function exportFixture({sessions, basic = profile, academic = details, errorPath, errorStatus = 503} = {}) {
  const calls = [];
  let sessionIndex = 0;
  const states = sessions || [
    {status:'authenticated',user:{...user,secret:'private'}},
    {status:'authenticated',user:{...user,token:'private'}},
  ];
  const api = createClient(async (path, options) => {
    calls.push({path,options});
    let data;
    if (path.endsWith('/session')) data = states[sessionIndex++];
    else if (path.endsWith('/profile/details')) data = {details:{...academic, token:'private'}};
    else if (path.endsWith('/profile')) data = {profile:{...basic,secret:'private'}};
    else assert.fail('Unexpected export request');
    const status = path === errorPath ? errorStatus : 200;
    return {ok:status === 200,status,json:async () => data};
  });
  return {api,calls};
}
test('account export projects verified identity and only owned account fields', async () => {
  const {api,calls} = exportFixture();
  const exported = await api.exportAccountData(id);
  assert.deepEqual(Object.keys(exported).sort(),['details','exportedAt','format','identity','profile']);
  assert.equal(exported.format,'masar-student-account-v1');
  assert.ok(Number.isFinite(Date.parse(exported.exportedAt)));
  assert.deepEqual(exported.identity,user);
  assert.deepEqual(exported.profile,profile);
  assert.deepEqual(exported.details,details);
  assert.deepEqual(calls.map(c=>c.path), [
    '/api/v1/auth/session','/api/v1/auth/profile','/api/v1/auth/profile/details','/api/v1/auth/session',
  ]);
  assert.ok(calls.every(c=>c.options.method === 'GET' && c.options.credentials === 'same-origin' && !c.options.body));
  assert.ok(!JSON.stringify(exported).includes('private'));
});

test('account export refuses guest, disabled or mismatched session and incomplete reads', async () => {
  for (const value of [{status:'guest'},{status:'disabled'},{status:'authenticated',user:{...user,id:other}}]) {
    const {api,calls} = exportFixture({sessions:[value]});
    await assert.rejects(api.exportAccountData(id),/Account session changed/);
    assert.equal(calls.length,1);
  }
  for (const value of [{status:'guest'},{status:'authenticated',user:{...user,id:other}},
    {status:'authenticated',user:{...user,email:'changed@example.invalid'}}]) {
    await assert.rejects(exportFixture({sessions:[{status:'authenticated',user},value]}).api.exportAccountData(id),/Account session changed/);
  }
  await assert.rejects(exportFixture({basic:{...profile,userId:other}}).api.exportAccountData(id),/Invalid authentication response/);
  await assert.rejects(exportFixture({academic:{...details,userId:other}}).api.exportAccountData(id),/Invalid authentication response/);
  for (const path of ['/api/v1/auth/profile','/api/v1/auth/profile/details','/api/v1/auth/session']) {
    await assert.rejects(exportFixture({errorPath:path}).api.exportAccountData(id),err=>err.status===503);
  }
});

test('account export in progress cannot complete after logout is started', async () => {
  let release;
  let entered;
  const waiting = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { entered = resolve; });
  const api = createClient(async path => {
    let data;
    if (path.endsWith('/session')) data={status:'authenticated',user};
    else if (path.endsWith('/profile/details')) { entered(); await waiting; data={details}; }
    else if (path.endsWith('/profile')) data={profile};
    else if (path.endsWith('/logout')) data={status:'guest',revocation:'confirmed'};
    else assert.fail('Unexpected request');
    return {ok:true,status:200,json:async()=>data};
  });
  const pending = api.exportAccountData(id);
  await requested;
  await api.logout();
  release();
  await assert.rejects(pending,/Account session changed/);
});

const learningSnapshot = {version:1,userId:id,revision:2,completedChapters:[1,3],passedLabs:[2]};
const learningPatch = {baseRevision:1,changes:[{kind:'chapter',number:3,completed:true}]};
function learningFixture(value, status = 200, raw = false) {
  const calls = [];
  const api = createClient(async (path, options) => {
    calls.push({path,options});
    return new Response(raw ? value : JSON.stringify(value), {status,headers:{'content-type':'application/json'}});
  });
  return {api,calls};
}
test('learning client sends only fixed paths, expected identity and bounded canonical patch', async () => {
  const {api,calls} = learningFixture(learningSnapshot);
  assert.deepEqual(await api.getLearningProgress(id), learningSnapshot);
  assert.deepEqual(await api.updateLearningProgress(id,learningPatch), learningSnapshot);
  assert.deepEqual(calls.map(call => call.path), ['/api/v1/auth/learning/progress','/api/v1/auth/learning/progress']);
  assert.deepEqual(calls[0].options.headers, {'X-Masar-Expected-User':id});
  assert.equal(calls[0].options.body, undefined);
  assert.deepEqual(calls[1].options.headers, {'Content-Type':'application/json','X-Masar-Auth':'1','X-Masar-Expected-User':id});
  assert.deepEqual(JSON.parse(calls[1].options.body), learningPatch);
  for (const bad of [{...learningPatch,userId:other},{baseRevision:'1',changes:learningPatch.changes},
    {baseRevision:1,changes:[{kind:'lab',number:1,completed:false}]},
    {baseRevision:1,changes:[...learningPatch.changes,...learningPatch.changes]}]) {
    await assert.rejects(api.updateLearningProgress(id,bad), /Invalid learning progress update/);
  }
  await assert.rejects(api.getLearningProgress('invalid'), /Invalid learning identity/);
  assert.equal(calls.length,2);
});
test('learning client fails closed on malformed snapshots, wrong account and uncertain PATCH', async () => {
  for (const bad of [{...learningSnapshot,userId:other},{...learningSnapshot,completedChapters:[3,1]},
    {...learningSnapshot,passedLabs:[1,1]},{...learningSnapshot,revision:'2'},{...learningSnapshot,private:'secret'}]) {
    await assert.rejects(learningFixture(bad).api.getLearningProgress(id), /Invalid authentication response/);
  }
  await assert.rejects(learningFixture({...learningSnapshot,completedChapters:[1]}).api.updateLearningProgress(id,learningPatch));
  await assert.rejects(learningFixture(JSON.stringify(learningSnapshot)+' '.repeat(4097),200,true).api.getLearningProgress(id));
  for (const status of [401,403,409,429,503]) {
    await assert.rejects(learningFixture({private:'secret'},status).api.getLearningProgress(id), e=>e.status===status&&!e.message.includes('secret'));
  }
});
test('learning client discards requests completed after local logout or cancellation', async () => {
  let release;
  const api = createClient(async path => path.endsWith('/logout')
    ? new Response(JSON.stringify({status:'guest',revocation:'confirmed'}),{status:200})
    : await new Promise(resolve => { release=()=>resolve(new Response(JSON.stringify(learningSnapshot),{status:200,headers:{'content-type':'application/json'}})); }));
  const pending=api.getLearningProgress(id);
  await api.logout();
  release();
  await assert.rejects(pending,/Account session changed/);
  const abort=new AbortController();
  const cancelled=api.getLearningProgress(id,abort.signal);
  abort.abort();
  release();
  await assert.rejects(cancelled,/Account session changed/);
});
