'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {routes,createClient,createMonitor,ApiError} = require('../dist/backend-client.js');
const payloads = {live:{status:'ok'},ready:{status:'ready',checks:{configuration:'ok',application:'ok',database:'disabled'}},status:{status:'ok',apiVersion:'v1',uptimeSeconds:124},version:{application:'Masar EDU',version:'2.16.0',apiVersion:'v1'},capabilities:{backend:true,database:false,authentication:false,cloudSync:false,remoteExecution:false}};
const reply = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','x-request-id':'abc-123',...headers}});
test('five allowed relative GET endpoints, no arbitrary URL or writes',async()=>{
 let count=0;const client=createClient({fetchImpl:async(path,options)=>{const key=Object.keys(routes).find(k=>routes[k]===path);assert.ok(key);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');count++;return reply(payloads[key]);}});
 for(const key of Object.keys(routes)){const v=await client.request(key);assert.deepEqual(v.data,payloads[key]);assert.equal(v.requestId,'abc-123');assert.ok(v.latencyMs>=0);}
 await assert.rejects(client.request('https://example.com'),{code:'UNKNOWN_ROUTE'});await assert.rejects(client.request('constructor'),{code:'UNKNOWN_ROUTE'});assert.equal(count,5);
});
test('readiness 503 is valid, bridge outage is not readiness',async()=>{
 const client=createClient({fetchImpl:async()=>reply({status:'not_ready',checks:{configuration:'ok',application:'unavailable',database:'unavailable'}},503)});assert.equal((await client.request('ready')).status,503);
 const offline=createClient({fetchImpl:async()=>reply({error:{code:'BACKEND_UNAVAILABLE',message:'private',requestId:'abc'}},503)});await assert.rejects(offline.request('ready'),{code:'BACKEND_UNAVAILABLE',status:503,message:'BACKEND_UNAVAILABLE'});
});
test('safe HTTP errors, static host, invalid schemas and non-JSON',async()=>{
 for(const [response,code] of [[reply({},429),'RATE_LIMITED'],[reply({},403),'FORBIDDEN'],[reply({},500),'HTTP_ERROR'],[new Response('Not found',{status:404}),'NOT_FOUND'],[new Response('<html>hello</html>',{status:200}),'INVALID_RESPONSE'],[reply({status:'ok',apiVersion:'v1',uptimeSeconds:-1}),'INVALID_RESPONSE']]){
  await assert.rejects(createClient({fetchImpl:async()=>response}).request('status'),{code});
 }
 const v=await createClient({fetchImpl:async()=>reply(payloads.live,200,{'x-request-id':'bad id'})}).request('live');assert.equal(v.requestId,null);
});
test('timeout, external cancellation, network failure',async()=>{
 const fetchImpl=(_path,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));
 await assert.rejects(createClient({fetchImpl,timeoutMs:15}).request('live'),{code:'TIMEOUT'});
 const controller=new AbortController();const pending=createClient({fetchImpl}).request('live',{signal:controller.signal});controller.abort();await assert.rejects(pending,{code:'CANCELLED'});
 await assert.rejects(createClient({fetchImpl:async()=>{throw Error('sensitive data')}}).request('live'),{code:'NETWORK_ERROR',message:'NETWORK_ERROR'});
});
test('monitor transitions, no stale results or overlapping requests',async()=>{
 let mode='online',calls=0,time=0;const client={request:async(key)=>{calls++;if(mode==='offline')throw new ApiError('BACKEND_UNAVAILABLE',503);return {status:mode==='degraded'&&key==='ready'?503:200,data:payloads[key],latencyMs:5};}};
 const seen=[];const monitor=createMonitor({client,full:true,now:()=>++time,onChange:s=>seen.push(s.state),intervalMs:100000});
 try{const first=monitor.start();assert.equal(monitor.refresh(),first);await first;assert.equal(calls,5);assert.equal(monitor.getSnapshot().state,'connected');assert.equal(monitor.getSnapshot().lastSuccess,1);
 mode='degraded';await monitor.refresh();assert.equal(monitor.getSnapshot().state,'degraded');assert.equal(monitor.getSnapshot().lastSuccess,1);
 mode='offline';await monitor.refresh();assert.equal(monitor.getSnapshot().state,'disconnected');assert.equal(monitor.getSnapshot().results.version.ok,false);
 mode='online';await monitor.refresh();assert.ok(seen.includes('reconnecting'));assert.equal(monitor.getSnapshot().state,'connected');assert.equal(monitor.getSnapshot().lastSuccess,4);
 }finally{monitor.stop();}
});
test('light monitor only polls health endpoints and stops pending work',async()=>{
 let keys=[];const client={request:(key,{signal})=>{keys.push(key);return new Promise((_res,rej)=>signal.addEventListener('abort',()=>rej(new ApiError('CANCELLED')),{once:true}));}};
 const monitor=createMonitor({client});const pending=monitor.start();await Promise.resolve();monitor.stop();await pending;assert.deepEqual(keys,['live','ready']);assert.equal(monitor.getSnapshot().checking,false);
});
test('automatic reconnect after a failed probe',async()=>{
 let mode='offline';let resolve;const connected=new Promise(r=>resolve=r);const client={request:async()=>{if(mode==='offline')throw new ApiError('BACKEND_UNAVAILABLE');return {status:200,data:{status:'ok'},latencyMs:1};}};
 const monitor=createMonitor({client,retryMs:10,intervalMs:1000,onChange:s=>{if(s.state==='connected')resolve();}});
 try{await monitor.start();assert.equal(monitor.getSnapshot().state,'disconnected');mode='online';let timer;try{await Promise.race([connected,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('reconnect timeout')),1000))]);}finally{clearTimeout(timer);}assert.equal(monitor.getSnapshot().state,'connected');}finally{monitor.stop();}
});
test('stop before dispatch does not send requests',async()=>{
 let calls=0;const monitor=createMonitor({client:{request:async()=>{calls++;return {status:200};}}});
 const flight=monitor.start();monitor.stop();await flight;assert.equal(calls,0);assert.equal(monitor.getSnapshot().checking,false);
});
test('resume clears stale metrics, keeps timestamps and ignores cancelled generation',async()=>{
 let delayed=false,resolveOld,resolveNew;const old=new Promise(r=>resolveOld=r), fresh=new Promise(r=>resolveNew=r);let generation=0;
 const monitor=createMonitor({now:()=>123,client:{request:async()=>{if(!delayed)return {status:200,data:{status:'ok'}};return generation===0?old:fresh;}}});
 try{await monitor.start();assert.equal(monitor.getSnapshot().lastSuccess,123);delayed=true;const previous=monitor.refresh();await Promise.resolve();monitor.stop();generation=1;const next=monitor.start();assert.equal(monitor.getSnapshot().state,'connecting');assert.deepEqual(monitor.getSnapshot().results,{});assert.equal(monitor.getSnapshot().lastSuccess,123);resolveOld({status:200});await previous;assert.equal(monitor.getSnapshot().checking,true);resolveNew({status:200});await next;assert.equal(monitor.getSnapshot().state,'connected');}finally{resolveOld({status:200});resolveNew({status:200});monitor.stop();}
});
test('refresh triggered by observer shares in-flight promise',async()=>{
 let calls=0,shared;const monitor=createMonitor({client:{request:async()=>{calls++;return {status:200};}},onChange:s=>{if(s.checking)shared=monitor.refresh();}});
 try{const first=monitor.start();assert.equal(shared,first);await first;assert.equal(calls,2);}finally{monitor.stop();}
});
test('HTTP errors retain status even with non-JSON response',async()=>{
 for(const [status,code] of [[403,'FORBIDDEN'],[500,'HTTP_ERROR']]){const client=createClient({fetchImpl:async()=>new Response('private upstream message',{status})});await assert.rejects(client.request('live'),{code,status,message:code});}
});


// Phase 05.2 - Database integration tests
const {resolveDatabaseState} = require('../dist/backend-client.js');

const dbPayload = (database, status = 200) => ({
  status: status === 200 ? 'ready' : 'not_ready',
  checks: {
    configuration: 'ok',
    application: status === 200 ? 'ok' : 'unavailable',
    database
  }
});

const dbSnapshot = (database, status = 200) => ({
  checking: false,
  results: {
    ready: {
      ok: true,
      value: {status, data: dbPayload(database, status)}
    }
  }
});

for (const [state, status] of [
  ['disabled', 200],
  ['ready', 200],
  ['checking', 503],
  ['unavailable', 503]
]) {
  test('database accepts valid state: ' + state, async () => {
    const client = createClient({
      fetchImpl: async () => reply(dbPayload(state, status), status)
    });
    const result = await client.request('ready');
    assert.equal(result.data.checks.database, state);
    assert.equal(resolveDatabaseState(dbSnapshot(state, status)), state);
  });
}

test('database rejects missing readiness state', async () => {
  const payload = dbPayload('ready');
  delete payload.checks.database;
  const client = createClient({
    fetchImpl: async () => reply(payload)
  });
  await assert.rejects(client.request('ready'), {
    code: 'INVALID_RESPONSE'
  });
});

test('database rejects invalid readiness states', async () => {
  for (const state of ['connected', 'error', null, true, 123]) {
    const client = createClient({
      fetchImpl: async () => reply(dbPayload(state))
    });
    await assert.rejects(client.request('ready'), {
      code: 'INVALID_RESPONSE'
    });
  }
});

test('database rejects inconsistent HTTP 200 states', async () => {
  for (const state of ['checking', 'unavailable']) {
    const client = createClient({
      fetchImpl: async () => reply(dbPayload(state))
    });
    await assert.rejects(client.request('ready'), {
      code: 'INVALID_RESPONSE'
    });
  }
});

test('database preserves valid states when application is unavailable', async () => {
  for (const state of ['disabled', 'ready']) {
    const client = createClient({
      fetchImpl: async () => reply(dbPayload(state, 503), 503)
    });
    const result = await client.request('ready');
    assert.equal(result.status, 503);
    assert.equal(resolveDatabaseState(dbSnapshot(state, 503)), state);
  }
});

test('database unknown is distinct from unavailable', () => {
  assert.equal(resolveDatabaseState(null), 'unknown');
  assert.equal(resolveDatabaseState({results:{}}), 'unknown');
  assert.equal(resolveDatabaseState({
    results:{ready:{ok:false,error:new ApiError('BACKEND_UNAVAILABLE',503)}}
  }), 'unknown');
  assert.equal(resolveDatabaseState(dbSnapshot('invalid')), 'unknown');
  assert.equal(resolveDatabaseState(dbSnapshot('unavailable',503)), 'unavailable');
  assert.equal(resolveDatabaseState({
    ...dbSnapshot('ready'),
    checking:true
  }), 'checking');
});

test('database monitor handles outage and recovery without stale state', async () => {
  let mode = 'ready';
  const seen = [];

  const client = createClient({
    fetchImpl: async path => {
      if (mode === 'offline') {
        return reply({error:{code:'BACKEND_UNAVAILABLE'}},503);
      }
      if (path === routes.live) return reply({status:'ok'});
      const status = mode === 'unavailable' ? 503 : 200;
      return reply(dbPayload(mode,status),status);
    }
  });

  const monitor = createMonitor({
    client,
    full:false,
    intervalMs:100000,
    onChange:s=>seen.push(resolveDatabaseState(s))
  });

  try {
    await monitor.start();
    assert.equal(resolveDatabaseState(monitor.getSnapshot()),'ready');

    mode = 'unavailable';
    await monitor.refresh();
    assert.equal(resolveDatabaseState(monitor.getSnapshot()),'unavailable');

    mode = 'offline';
    await monitor.refresh();
    assert.equal(resolveDatabaseState(monitor.getSnapshot()),'unknown');

    mode = 'ready';
    await monitor.refresh();
    assert.equal(resolveDatabaseState(monitor.getSnapshot()),'ready');
    assert.ok(seen.includes('checking'));
  } finally {
    monitor.stop();
  }
});
