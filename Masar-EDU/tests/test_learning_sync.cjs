'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../dist/learning-sync-engine.js');
const {pure} = sync;
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const empty = () => ({revision:0,completedChapters:[],passedLabs:[]});
const turn = () => new Promise(r => setImmediate(r));
const chapter = (number,completed = true) => ({kind:'chapter',number,completed});
const lab = number => ({kind:'lab',number,completed:true});
const error = status => Object.assign(new Error('fixture'),{status});
function deferred() {
  let resolve,reject;
  const promise = new Promise((a,b) => {resolve=a;reject=b;});
  return {promise,resolve,reject};
}
function fixture() {
  const state = {id:A,offline:false,rows:new Map(),records:new Map(),calls:[],beforePatch:null,afterPatch:null,beforeGet:null,failStorage:false};
  const row = id => state.rows.get(id) || empty();
  const auth = id => { if (state.id !== id) throw error(403); if (state.offline) throw error(503); };
  const response = id => ({version:1,userId:id,...structuredClone(row(id))});
  const change = (id,changes) => {
    const r = structuredClone(row(id)), old = JSON.stringify(r);
    for (const item of changes) {
      const k = item.kind === 'chapter' ? 'completedChapters':'passedLabs';
      const vals = new Set(r[k]);
      if (item.completed) vals.add(item.number); else vals.delete(item.number);
      r[k] = [...vals].sort((a,b)=>a-b);
    }
    if (old !== JSON.stringify(r)) r.revision++;
    state.rows.set(id,r);
    return response(id);
  };
  const client = {
    async getSession() { state.calls.push('session'); if (state.offline) throw error(503);
      return state.id ? {status:'authenticated',user:{id:state.id,email:'private@example.invalid'}}:{status:'guest'}; },
    async getLearningProgress(id) { state.calls.push('get'); auth(id); if (state.beforeGet) await state.beforeGet(); auth(id); return response(id); },
    async updateLearningProgress(id,patch) {
      state.calls.push({id,patch:structuredClone(patch)});
      auth(id); if (state.beforePatch) await state.beforePatch(id,patch); auth(id);
      if (row(id).revision !== patch.baseRevision) throw error(409);
      const result = change(id,patch.changes);
      if (state.afterPatch) await state.afterPatch(id,patch);
      return result;
    },
  };
  const store = {
    async read(key) { if (state.failStorage) throw Error('fixture'); return structuredClone(state.records.get(key) || null); },
    async update(key,fn) { if (state.failStorage) throw Error('fixture');
      const value = pure.validate(fn(structuredClone(state.records.get(key)||null)));
      state.records.set(key,value); return structuredClone(value); },
  };
  const locked = new Set();
  const lock = async (key,fn) => {
    if (locked.has(key)) throw Object.assign(Error('fixture'),{syncCode:'busy'});
    locked.add(key); try { return await fn(); } finally { locked.delete(key); }
  };
  const engine = () => sync.createEngine({client,store,lock,now:()=>1234});
  return {state,row,change,client,store,lock,engine,patches:()=>state.calls.filter(x=>typeof x==='object')};
}
async function enabled(f) {
  const engine = f.engine(), initial = await engine.activate();
  assert.equal(initial.status,'device-only');
  const v = await engine.enable(initial.token);
  assert.equal(v.status,'synced');
  return [engine,v.token];
}
test('strict persisted state, bounded coalescing, explicit unmark and latest generation', () => {
  let r = pure.fresh(empty(),0);
  r = pure.enqueue(r,[chapter(1),lab(8)]);
  const old = structuredClone(r.pending);
  r = pure.enqueue(r,[chapter(1,false)]);
  const remote = {revision:1,completedChapters:[1],passedLabs:[8]};
  r = pure.reconcile(r,remote,old,1);
  assert.deepEqual(r.pending.map(p=>[p.kind,p.number,p.completed,p.base]),[['chapter',1,false,true]]);
  assert.deepEqual(pure.effective(r),{revision:1,completedChapters:[],passedLabs:[8]});
  assert.throws(()=>pure.validate({...r,userId:A}));
  assert.throws(()=>pure.validate({...r,pending:[{...r.pending[0],baseRevision:0}]}));
  assert.throws(()=>pure.enqueue(r,[{kind:'lab',number:1,completed:false}]));
  assert.throws(()=>pure.reconcile(r,empty(),[],2));
  assert.throws(()=>pure.reconcile(r,{...remote,completedChapters:[]},[],2));
  assert.throws(()=>pure.reconcile(r,{...remote,revision:2,passedLabs:[]},[],2));
  for(let n=0;n<100;n++) r=pure.enqueue(r,[chapter(1,!!(n%2))]);
  assert.equal(r.pending.length,1);
});
test('opt-in never uploads; queue is durable, local fields private, explicit flush and no-op',async()=>{
  const f=fixture(), e=f.engine();
  assert.deepEqual(f.state.calls,[]);
  let v=await e.activate();
  assert.equal(v.status,'device-only'); assert.deepEqual(f.state.calls,['session']);
  v=await e.enable(v.token);
  assert.equal(v.status,'synced'); assert.equal(f.patches().length,0);
  const t=v.token;
  await e.writeLocal({score:9,last:{path:'/chapters/1/',y:12.5},started:true},t);
  await e.queue([chapter(3),lab(2)],t);
  assert.deepEqual(e.view().effective.completedChapters,[3]);
  assert.equal(e.view().pendingCount,2);
  assert.equal(f.patches().length,0);
  v=await e.flush(t);
  assert.equal(v.status,'synced'); assert.equal(v.pendingCount,0);
  assert.deepEqual(f.row(A),{revision:1,completedChapters:[3],passedLabs:[2]});
  assert.deepEqual(f.patches()[0].patch,{baseRevision:0,changes:[chapter(3),lab(2)]});
  await e.queue([chapter(3,false)],t); await e.flush(t);
  assert.deepEqual(f.row(A).completedChapters,[]);
  await e.queue([chapter(3,false)],t); await e.flush(t);
  assert.equal(f.row(A).revision,2); assert.equal(f.patches().length,2);
  const stored=JSON.stringify([...f.state.records]);
  assert(!stored.includes(A)); assert(!stored.includes('private@')); assert(!stored.includes('userId'));
});
test('409 rebase preserves disjoint progress and retries once',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([lab(4)],t);
  f.state.beforePatch=()=>{f.state.beforePatch=null;f.change(A,[chapter(2)]);};
  assert.equal((await e.flush(t)).status,'synced');
  assert.deepEqual(f.row(A),{revision:2,completedChapters:[2],passedLabs:[4]});
  assert.equal(f.patches().length,2);
});
test('lost acknowledgement is observed via GET without duplicate PATCH',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([chapter(7)],t);
  f.state.afterPatch=()=>{f.state.afterPatch=null;throw Error('lost');};
  assert.equal((await e.flush(t)).status,'synced');
  assert.equal(f.patches().length,1); assert.equal(e.view().pendingCount,0);
});
test('new reversal during PATCH is not cleared by older acknowledgement',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([chapter(1)],t);
  const gate=deferred(); f.state.afterPatch=()=>gate.promise;
  const flush=e.flush(t);
  await turn(); assert.equal(f.patches().length,1);
  await e.queue([chapter(1,false)],t);
  gate.resolve(); f.state.afterPatch=null;
  assert.equal((await flush).status,'pending');
  assert.deepEqual(e.view().effective.completedChapters,[]);
  assert.equal(e.view().pendingCount,1);
  assert.equal((await e.flush(t)).status,'synced');
  assert.deepEqual(f.row(A).completedChapters,[]);
});
test('offline pending, pause, verified reload and isolated account switch',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([lab(8)],t); await e.pause(t);
  const count=f.patches().length;
  assert.equal((await e.flush(t)).status,'paused');
  assert.equal(f.patches().length,count);
  f.state.offline=true;
  assert.equal((await e.resume(t)).status,'unavailable');
  const reload=f.engine();
  assert.equal((await reload.activate()).status,'unavailable');
  assert.equal(reload.view().effective,undefined);
  f.state.offline=false; f.state.id=B;
  const b=await reload.activate();
  assert.equal(b.status,'device-only'); await reload.enable(b.token);
  assert.deepEqual(reload.view().effective.passedLabs,[]);
  f.state.id=A; const a=await reload.activate();
  assert.equal(a.status,'paused'); assert.equal(a.pendingCount,1);
  assert.equal((await reload.resume(a.token)).status,'synced');
  assert.deepEqual(f.row(A).passedLabs,[8]); assert.deepEqual(f.row(B),empty());
});
test('logout and cookie swap during a request invalidate without cross-account state',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([lab(3)],t);
  const gate=deferred(); f.state.beforePatch=()=>gate.promise;
  const running=e.flush(t); await turn();
  e.invalidate(); f.state.id=B;
  const b=await e.activate(); await e.enable(b.token);
  gate.resolve(); await running;
  assert.equal(e.view().token,b.token);
  assert.deepEqual(e.view().effective.passedLabs,[]);
  assert.deepEqual(f.row(B),empty());
  await assert.rejects(e.queue([chapter(1)],t));
  f.state.id=A; const a=await e.activate();
  assert.equal(a.pendingCount,1);
  f.state.id=B;
  const mismatch=await e.flush(a.token);
  assert.equal(mismatch.status,'unverified'); assert.equal(mismatch.effective,undefined);
});
test('persistent conflicts, safe HTTP failures, and corrupt cache stop automatic sends',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  await e.queue([chapter(5)],t);
  f.state.beforePatch=()=>f.change(A,[chapter(1,!f.row(A).completedChapters.includes(1))]);
  assert.equal((await e.flush(t)).status,'review'); assert.equal(f.patches().length,2);
  assert.equal(e.view().pendingCount,1);
  f.state.beforePatch=()=>{throw error(429);};
  assert.equal((await e.flush(t)).status,'unavailable'); assert.equal(f.patches().length,3);
  f.state.beforePatch=()=>{throw error(403);};
  assert.equal((await e.flush(t)).status,'unverified'); assert.equal(e.view().effective,undefined);
  const key=await sync.deriveKey(A);
  f.state.records.get(key).sequence=-1;
  const bad=f.engine(); assert.equal((await bad.activate()).status,'review');
  assert.equal(bad.view().effective,undefined);
});
test('storage failure does not acknowledge local edit or enable unsafe fallback',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  f.state.failStorage=true;
  await assert.rejects(e.queue([chapter(1)],t));
  assert.equal(e.view().status,'unavailable'); assert.equal(e.view().pendingCount,0);
  await assert.rejects(async()=>e.flush(t));
  assert.equal(f.patches().length,0);
});
test('legacy preview is bounded and never accesses unrelated data',()=>{
  const data = new Map([['java-campus-v1',JSON.stringify({done:[2,1,2],private:'never'})],['masar-java-lab-3','passed'],['masar-java-lab-8','bad']]);
  const storage={getItem(k){assert(k==='java-campus-v1'||/^masar-java-lab-[1-8]$/.test(k));return data.get(k)??null;}};
  assert.deepEqual(sync.previewLegacy(storage),{chapters:[1,2],labs:[3],chapterWarning:false,labWarning:true});
  data.set('java-campus-v1','{"done":[1,9]}');
  assert.deepEqual(sync.previewLegacy(storage).chapters,[]);
  assert.equal(sync.previewLegacy(storage).chapterWarning,true);
});
test('cross-tab local-only updates preserve a confirmed status but new pending changes remain pending',async()=>{
  const f=fixture(),[e,t]=await enabled(f);
  const other=f.engine(),v=await other.activate();
  await other.writeLocal({last:{path:'/chapters/4/',y:120},started:true},v.token);
  const local=await e.reloadLocal(t);
  assert.equal(local.status,'synced');
  assert.deepEqual(local.local.last,{path:'/chapters/4/',y:120});
  await other.queue([chapter(4)],v.token);
  assert.equal((await e.reloadLocal(t)).status,'pending');
  await other.flush(v.token);
  assert.equal((await e.reloadLocal(t)).status,'cached');
  assert.equal((await e.flush(t)).status,'synced');
  await other.pause(v.token);
  assert.equal((await e.reloadLocal(t)).status,'paused');
});
