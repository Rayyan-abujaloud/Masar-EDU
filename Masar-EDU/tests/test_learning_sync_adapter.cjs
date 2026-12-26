'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const sync=require('../dist/learning-sync-engine.js');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const wait=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('condition timed out');};
test('adapter gates startup, isolates scoped writes, logout, pause, copy, and explicit device fallback',async()=>{
  let session=null,online=true,apiReads=0,patches=0,resolver;
  const rows=new Map(),records=new Map(),messages=[];
  const empty=()=>({revision:0,completedChapters:[],passedLabs:[]});
  const row=id=>rows.get(id)||empty();
  const snapshot=id=>({version:1,userId:id,...structuredClone(row(id))});
  const client={
    async getSession(){if(resolver)await new Promise(r=>{resolver=r;});if(!online)throw Error('offline');return session?{status:'authenticated',user:{id:session,email:'fixture@example.invalid'}}:{status:'guest'};},
    async getLearningProgress(id){apiReads++;if(session!==id)throw Object.assign(Error(),{status:403});return snapshot(id);},
    async updateLearningProgress(id,patch){patches++;assert.equal(id,session);const r=structuredClone(row(id));assert.equal(patch.baseRevision,r.revision);
      for(const c of patch.changes){const field=c.kind==='chapter'?'completedChapters':'passedLabs';const values=new Set(r[field]);if(c.completed)values.add(c.number);else values.delete(c.number);r[field]=[...values].sort((a,b)=>a-b);}r.revision++;rows.set(id,r);return snapshot(id);}
  };
  const storage=new Map([['java-campus-v1',JSON.stringify({done:[3],score:8,started:true,last:null})],['masar-java-lab-2','passed']]);
  const page=new EventTarget(),doc=new EventTarget();
  doc.querySelector=s=>s.startsWith('[data-completion]')?{}:null;doc.hidden=false;
  class Channel extends EventTarget{postMessage(v){messages.push(v);}}
  const ctx={window:page,document:doc,location:{pathname:'/chapters/1/'},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    BroadcastChannel:Channel,Event,structuredClone,setTimeout,clearTimeout,MasarLearningSync:{
      ...sync,createEngine:opts=>sync.createEngine({...opts,store:{async read(k){return structuredClone(records.get(k)||null);},async update(k,fn){const r=fn(structuredClone(records.get(k)||null));records.set(k,structuredClone(r));return structuredClone(r);}},lock:async(k,fn)=>fn()})
    },masarLanguage:'en'};
  page.MasarLearningSync=ctx.MasarLearningSync;page.MasarAuthClient=client;
  resolver=true;
  vm.runInNewContext(fs.readFileSync(require.resolve('../dist/learning-progress-adapter.js'),'utf8'),ctx);
  const p=page.MasarProgress;
  assert.equal(p.status().mode,'checking');assert.equal(p.capture(),null);assert.equal(p.read().done.length,0);
  resolver();resolver=null;await p.ready();
  assert.equal(p.status().mode,'device');assert.deepEqual([...p.read().done],[3]);
  assert.equal(await p.setChapter(4,true,p.capture()),true);
  assert.deepEqual(JSON.parse(storage.get('java-campus-v1')).done,[3,4]);
  session=A;await p.recheck();
  assert.equal(p.status().status,'device-only');assert.equal(apiReads,0);assert.equal(patches,0);
  const old=p.capture(),raw=storage.get('java-campus-v1');
  await p.enable();assert.equal(p.status().mode,'account');
  assert.equal(p.read().done.length,0);assert.equal(patches,0);assert.equal(p.owns(old),false);
  await p.pause();assert.equal(p.status().status,'paused');
  assert.equal(await p.setChapter(1,true,p.capture()),true);assert.equal(patches,0);
  assert.equal(storage.get('java-campus-v1'),raw);
  await p.resume();assert.equal(p.status().status,'synced');assert.deepEqual(row(A).completedChapters,[1]);
  const selected=[{kind:'chapter',number:3,completed:true},{kind:'lab',number:2,completed:true}];
  assert.equal(await p.copy(selected),true);assert.deepEqual(row(A).completedChapters,[1,3]);assert.deepEqual(row(A).passedLabs,[2]);
  assert.equal(storage.get('java-campus-v1'),raw);
  const key=p.capture();p.authStart();assert.equal(p.capture(),null);assert.equal(p.read().done.length,0);
  session=B;p.authEnd();await wait(()=>p.status().status==='device-only');
  assert.equal(await p.passLab(8,key),false);assert.equal(storage.has('masar-java-lab-8'),false);
  await p.enable();assert.equal(p.read().done.length,0);assert.equal(p.read().passed.length,0);
  online=false;await p.recheck();assert.equal(p.status().mode,'device');assert.deepEqual([...p.read().done],[3,4]);
  assert(!JSON.stringify([...records]).includes(A));assert(!JSON.stringify(messages).includes(A));assert(!JSON.stringify(messages).includes(B));
});
test('another tab observing sign-in during scope activation does not restart the opted-in account',async()=>{
  let session=null;
  const records=new Map(),channels=[],messages=[];
  const client={
    async getSession(){return session?{status:'authenticated',user:{id:session,email:'fixture@example.invalid'}}:{status:'guest'};},
    async getLearningProgress(id){assert.equal(id,session);return {version:1,userId:id,revision:0,completedChapters:[],passedLabs:[]};},
    async updateLearningProgress(){assert.fail('no automatic upload');}
  };
  const store={async read(k){return structuredClone(records.get(k)||null);},async update(k,fn){const r=fn(structuredClone(records.get(k)||null));records.set(k,structuredClone(r));return structuredClone(r);}};
  const locks=new Set();
  const lock=async(k,fn)=>{if(locks.has(k))throw Object.assign(Error('locked'),{syncCode:'busy'});locks.add(k);try{return await fn();}finally{locks.delete(k);}};
  class Channel extends EventTarget{
    constructor(){super();channels.push(this);}
    postMessage(data){messages.push(data);for(const c of channels){if(c!==this)setImmediate(()=>c.dispatchEvent(new MessageEvent('message',{data})));}}
  }
  function tab(){
    const page=new EventTarget(),doc=new EventTarget();
    doc.querySelector=s=>s.startsWith('[data-completion]')?{}:null;doc.hidden=false;
    const module={...sync,createEngine:opts=>sync.createEngine({...opts,store,lock,hash:async id=>id===A?'a'.repeat(64):'b'.repeat(64)})};
    const ctx={window:page,document:doc,location:{pathname:'/chapters/1/'},localStorage:{getItem:()=>null,setItem:()=>assert.fail('unexpected device write')},
      BroadcastChannel:Channel,Event,structuredClone,setTimeout,clearTimeout,MasarLearningSync:module,masarLanguage:'en'};
    page.MasarLearningSync=module;page.MasarAuthClient=client;
    vm.runInNewContext(fs.readFileSync(require.resolve('../dist/learning-progress-adapter.js'),'utf8'),ctx);
    return page.MasarProgress;
  }
  const b=tab();await b.ready();
  assert.equal(b.status().status,'guest');
  session=B;
  const a=tab();await a.ready();
  assert.equal(a.status().status,'device-only');
  // Only the first tab is aware of the sign-in. Its opt-in wakes up the other tab.
  const v=await a.enable();
  assert.equal(v.status,'synced');const token=v.token;
  await wait(()=>b.status().mode==='account');
  await new Promise(r=>setImmediate(r));
  assert.equal(a.status().token,token,'an observational sign-in must not invalidate the new account');
  assert.equal(a.status().status,'synced');
  assert.equal(b.status().mode,'account');
  assert.deepEqual(messages,['scope-change']);
  assert.equal(a.read().done.length,0);
  assert.equal(b.read().done.length,0);
  // A real change away from a verified identity still invalidates both tabs.
  const old=a.capture();session=A;
  await b.recheck();
  await wait(()=>a.status().status==='device-only');
  assert.equal(a.owns(old),false);
  assert.equal(b.status().status,'device-only');
  assert.deepEqual(messages,['scope-change','auth-end']);
});
