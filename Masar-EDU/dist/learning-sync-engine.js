'use strict';
// Phase 05.5: isolated, explicit-opt-in progress state. No automatic I/O.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./auth-client.js').learningContract);
  else root.MasarLearningSync = factory(root.MasarLearningContract);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (contract) {
  const fail = (code = 'review') => { throw Object.assign(new Error('Learning synchronization unavailable'), {syncCode:code}); };
  const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) &&
    Reflect.ownKeys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
  const clone = v => structuredClone(v);
  const idKey = c => c.kind + ':' + c.number;
  const field = c => c.kind === 'chapter' ? 'completedChapters' : 'passedLabs';
  const bit = (s,c) => s[field(c)].includes(c.number);
  const intent = ({kind,number,completed}) => ({kind,number,completed});
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  const localPath = /^\/(?:chapters\/[1-7]|labs\/[1-8]|exam\/java(?:\/practice)?)\/$/;
  const fakeId = '00000000-0000-4000-8000-000000000001';
  const validKey = key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key);
  function snapshot(data,id,patch) {
    const {revision,completedChapters,passedLabs} = contract.projectSnapshot(data,id,patch);
    return {revision,completedChapters,passedLabs};
  }
  function confirmed(value) {
    if (!exact(value,['revision','completedChapters','passedLabs'])) fail();
    try { return snapshot({version:1,userId:fakeId,...value},fakeId); } catch { fail(); }
  }
  function local(value) {
    if (!exact(value,['score','last','started']) ||
        (value.score !== null && (!Number.isInteger(value.score) || value.score < 0 || value.score > 12)) ||
        typeof value.started !== 'boolean') fail();
    if (value.last !== null && (!exact(value.last,['path','y']) ||
        typeof value.last.path !== 'string' || !localPath.test(value.last.path) ||
        !Number.isFinite(value.last.y) || value.last.y < 0 || value.last.y > 1000000)) fail();
    return clone(value);
  }
  function validate(record) {
    if (!exact(record,['version','optedIn','paused','confirmed','pending','sequence','local','lastSyncedAt']) ||
        record.version !== 1 || record.optedIn !== true || typeof record.paused !== 'boolean' ||
        !natural(record.sequence) || (record.lastSyncedAt !== null && !natural(record.lastSyncedAt)) ||
        !Array.isArray(record.pending) || record.pending.length > 15) fail();
    const base = confirmed(record.confirmed);
    const seen = new Set(), sequences = new Set();
    for (const p of record.pending) {
      if (!exact(p,['kind','number','completed','base','baseRevision','sequence']) ||
          typeof p.base !== 'boolean' || p.baseRevision !== base.revision ||
          p.base !== bit(base,p) || !natural(p.sequence) || p.sequence < 1 ||
          p.sequence > record.sequence || seen.has(idKey(p)) || sequences.has(p.sequence)) fail();
      try { contract.normalizePatch({baseRevision:base.revision,changes:[intent(p)]}); } catch { fail(); }
      seen.add(idKey(p)); sequences.add(p.sequence);
    }
    local(record.local);
    return clone(record);
  }
  function fresh(value,now) {
    return validate({version:1,optedIn:true,paused:false,confirmed:confirmed(value),pending:[],sequence:0,
      local:{score:null,last:null,started:false},lastSyncedAt:now});
  }
  function enqueue(record,changes) {
    const r = validate(record);
    const patch = contract.normalizePatch({baseRevision:r.confirmed.revision,changes});
    for (const c of patch.changes) {
      if (r.sequence === Number.MAX_SAFE_INTEGER) fail();
      r.pending = r.pending.filter(p => idKey(p) !== idKey(c));
      r.pending.push({...c,base:bit(r.confirmed,c),baseRevision:r.confirmed.revision,sequence:++r.sequence});
    }
    return validate(r);
  }
  function effective(record) {
    const r = validate(record), result = clone(r.confirmed);
    for (const p of r.pending) {
      const values = new Set(result[field(p)]);
      if (p.completed) values.add(p.number); else values.delete(p.number);
      result[field(p)] = [...values].sort((a,b) => a-b);
    }
    return result;
  }
  function reconcile(record,remote,captured,now) {
    const r = validate(record), s = confirmed(remote);
    // Equal revision must mean equal flags, and a remote reset requires review.
    if (s.revision < r.confirmed.revision ||
        (s.revision === r.confirmed.revision && (JSON.stringify(s.completedChapters) !== JSON.stringify(r.confirmed.completedChapters) || JSON.stringify(s.passedLabs) !== JSON.stringify(r.confirmed.passedLabs)))) fail();
    if (r.confirmed.passedLabs.some(n => !s.passedLabs.includes(n))) fail();
    const submitted = new Map(captured.map(p => [idKey(p),p.sequence]));
    r.pending = r.pending.filter(p => !(submitted.get(idKey(p)) === p.sequence && bit(s,p) === p.completed))
      .map(p => ({...p,base:bit(s,p),baseRevision:s.revision}));
    r.confirmed = s;
    r.lastSyncedAt = now;
    return validate(r);
  }
  async function deriveKey(id,crypto = globalThis.crypto) {
    const bytes = new TextEncoder().encode('masar-learning-sync:v1:' + contract.canonicalId(id));
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,'0')).join('');
  }
  function createIndexedStore(indexedDB = globalThis.indexedDB) {
    let opening;
    function open() {
      if (!indexedDB) return Promise.reject(new Error('Durable storage unavailable'));
      if (!opening) {
        opening = new Promise((resolve,reject) => {
          const req = indexedDB.open('masar-learning-sync-v1',1);
          req.onupgradeneeded = () => req.result.createObjectStore('accounts');
          req.onerror = req.onblocked = () => reject(new Error('Durable storage unavailable'));
          req.onsuccess = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('accounts')) { db.close(); reject(new Error('Durable storage unavailable')); return; }
            db.onversionchange = () => { db.close(); opening = undefined; };
            resolve(db);
          };
        }).catch(e => { opening = undefined; throw e; });
      }
      return opening;
    }
    async function transaction(key,fn) {
      if (!validKey(key)) fail();
      const db = await open();
      return new Promise((resolve,reject) => {
        const tx = fn ? db.transaction('accounts','readwrite',{durability:'strict'}) : db.transaction('accounts','readonly');
        const store = tx.objectStore('accounts');
        let result, error;
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => reject(error || new Error('Durable storage unavailable'));
        const req = store.get(key);
        req.onsuccess = () => {
          try {
            const previous = req.result === undefined ? null : validate(req.result);
            result = fn ? validate(fn(previous)) : previous;
            if (fn) store.put(result,key);
          } catch (e) { error = e; tx.abort(); }
        };
      });
    }
    return Object.freeze({read:key => transaction(key),update:(key,fn) => transaction(key,fn)});
  }
  function createWebLock(locks = globalThis.navigator?.locks) {
    const acquire = async (key,fn) => {
      if (!validKey(key) || !locks?.request) fail('unavailable');
      return locks.request('masar-learning-sync:v1:'+key,{mode:'exclusive',ifAvailable:true},
        lock => lock ? fn() : fail('busy'));
    };
    acquire.available = !!locks?.request;
    return acquire;
  }
  function createEngine({client = globalThis.MasarAuthClient, store = createIndexedStore(),
      lock = createWebLock(), hash = deriveKey, now = Date.now, notify = () => {}} = {}) {
    let scope = null, generation = 0, current = {status:'unverified',token:0,enabled:false};
    const view = () => clone(current);
    function publish(status,s = scope) {
      if (s !== scope) return view();
      const r = s?.record;
      current = {status,token:generation,authenticated:!!s,enabled:!!r,paused:r?.paused ?? false,
        pendingCount:r?.pending.length ?? 0,lastSyncedAt:r?.lastSyncedAt ?? null};
      if (r) {
        current.confirmed = clone(r.confirmed);
        current.effective = effective(r);
        current.local = clone(r.local);
      }
      try { notify(view()); } catch { /* A view callback cannot change persisted state. */ }
      return view();
    }
    function invalidate(status = 'unverified') {
      scope?.controller.abort();
      scope = null;
      generation++;
      return publish(status);
    }
    const statusFor = (s,clean = 'cached') => s.record?.paused ? 'paused' : s.record?.pending.length ? 'pending' : clean;
    function check(s) {
      if (!s || scope !== s || s.controller.signal.aborted) fail('stale');
    }
    function requireScope(token,enabled = true) {
      const s = scope;
      check(s);
      if (token !== generation || !s.ready || (enabled && !s.record) || s.blocked) fail('unavailable');
      return s;
    }
    function rejectAuth(s,status = 'unverified') {
      check(s);
      invalidate(status);
      fail('stale');
    }
    async function verify(s) {
      check(s);
      const session = await client.getSession();
      check(s);
      if (session.status !== 'authenticated' || contract.canonicalId(session.user.id) !== s.id)
        rejectAuth(s,session.status === 'guest' || session.status === 'disabled' ? session.status : 'unverified');
    }
    function handle(s,e,storage = false) {
      if (scope !== s || e.syncCode === 'stale') return view();
      if ([401,403].includes(e.status)) return invalidate();
      if (storage && e.syncCode !== 'busy') s.blocked = true;
      return publish(e.syncCode === 'review' || [400,405,409,413,415].includes(e.status) ? 'review' :
        e.syncCode === 'busy' ? 'busy' : 'unavailable',s);
    }
    async function activate() {
      invalidate('checking');
      const ticket = generation;
      try {
        const session = await client.getSession();
        if (ticket !== generation) return view();
        if (session.status !== 'authenticated') return publish(session.status === 'guest' || session.status === 'disabled' ? session.status : 'unavailable');
        const id = contract.canonicalId(session.user.id);
        const s = {id,controller:new AbortController(),record:null,blocked:false,flight:null};
        scope = s;
        s.key = await hash(id);
        check(s);
        if (!validKey(s.key)) fail();
        const cached = await store.read(s.key);
        check(s);
        if (cached !== null) s.record = validate(cached);
        if (lock.available === false) { s.blocked = true; return publish('unavailable',s); }
        s.ready = true;
        return publish(s.record ? statusFor(s) : 'device-only',s);
      } catch(e) {
        if (ticket !== generation) return view();
        if (scope) { scope.blocked = true; return handle(scope,e,true); }
        return publish('unavailable');
      }
    }
    async function commit(s,fn) {
      check(s);
      try {
        const r = await store.update(s.key,previous => {
          check(s); // A queued transaction may start after auth invalidation.
          return fn(previous);
        });
        check(s);
        s.record = validate(r);
        return s.record;
      } catch(e) {
        if (scope === s && e.syncCode !== 'stale') s.blocked = true;
        throw e;
      }
    }
    const existing = r => { if (!r) fail(); return r; };
    async function refreshRecord(s) {
      check(s);
      try {
        const r = await store.read(s.key);
        check(s);
        s.record = validate(existing(r));
        return s.record;
      } catch(e) { if (scope === s && e.syncCode !== 'stale') s.blocked = true; throw e; }
    }
    async function enable(token) {
      const s = requireScope(token,false);
      try {
        return await lock(s.key,async () => {
          await verify(s);
          const remote = snapshot(await client.getLearningProgress(s.id,s.controller.signal),s.id);
          check(s);
          await commit(s,r => r ? reconcile(r,remote,[],now()) : fresh(remote,now()));
          return publish(statusFor(s,'synced'),s);
        });
      } catch(e) { return handle(s,e); }
    }
    async function queue(changes,token) {
      const s = requireScope(token);
      changes = contract.normalizePatch({baseRevision:s.record.confirmed.revision,changes}).changes;
      try {
        await commit(s,r => enqueue(existing(r),changes));
        return publish(statusFor(s),s);
      } catch(e) { handle(s,e); throw new Error('Learning progress was not saved'); }
    }
    function cleanLocalStatus(s) {
      // A cross-tab local-only write is not a loss of server confirmation.
      // Do not claim synchronization for a new revision or different flags
      // until this tab has verified the server again.
      if(current.status==='synced' && current.pendingCount===0 &&
          JSON.stringify(current.confirmed)===JSON.stringify(s.record.confirmed)) return 'synced';
      return current.status==='syncing'?'syncing':'cached';
    }
    async function writeLocal(patch,token) {
      const s = requireScope(token);
      if (!patch || typeof patch !== 'object' || Array.isArray(patch) ||
          !Reflect.ownKeys(patch).length || !Reflect.ownKeys(patch).every(k => ['score','last','started'].includes(k))) fail();
      local({...s.record.local,...patch});
      try {
        await commit(s,r => {
          r = existing(r); r.local = local({...r.local,...patch}); return r;
        });
        return publish(statusFor(s,cleanLocalStatus(s)),s);
      } catch(e) { handle(s,e); throw new Error('Learning progress was not saved'); }
    }
    async function reloadLocal(token) {
      const s = requireScope(token);
      try { await refreshRecord(s); return publish(statusFor(s,cleanLocalStatus(s)),s); }
      catch(e) { return handle(s,e); }
    }
    async function pause(token) {
      const s = requireScope(token);
      try {
        await commit(s,r => ({...existing(r),paused:true}));
        return publish('paused',s);
      } catch(e) { return handle(s,e); }
    }
    async function resume(token) {
      const s = requireScope(token);
      try {
        await verify(s);
        await commit(s,r => ({...existing(r),paused:false}));
        return flush(token);
      } catch(e) { return handle(s,e); }
    }
    async function flushRun(s) {
      return lock(s.key,async () => {
        await verify(s);
        await refreshRecord(s);
        if (s.record.paused) return publish('paused',s);
        publish('syncing',s);
        const get = async () => {
          check(s);
          const captured = clone(s.record.pending);
          const remote = snapshot(await client.getLearningProgress(s.id,s.controller.signal),s.id);
          check(s);
          return commit(s,r => reconcile(existing(r),remote,captured,now()));
        };
        await get();
        for (let attempt = 0; attempt < 2; attempt++) {
          await refreshRecord(s);
          if (s.record.paused || !s.record.pending.length) return publish(statusFor(s,'synced'),s);
          // Another synchronous local transaction may add an intent after capture.
          const captured = clone(s.record.pending);
          const patch = contract.normalizePatch({baseRevision:s.record.confirmed.revision,changes:captured.map(intent)});
          try {
            check(s);
            const remote = snapshot(await client.updateLearningProgress(s.id,patch,s.controller.signal),s.id,patch);
            check(s);
            await commit(s,r => reconcile(existing(r),remote,captured,now()));
            return publish(statusFor(s,'synced'),s);
          } catch(e) {
            if (scope !== s || s.blocked || e.syncCode === 'stale' || e.syncCode === 'review' ||
                [400,401,403,405,413,415,429,503].includes(e.status)) throw e;
            if (attempt === 1) fail();
            // Conflict or uncertain acknowledgement: observe, never blindly replay.
            await verify(s);
            await refreshRecord(s);
            await get();
          }
        }
        fail();
      });
    }
    function flush(token) {
      const s = requireScope(token);
      if (s.flight) return s.flight;
      s.flight = flushRun(s).catch(e => handle(s,e)).finally(() => { s.flight = null; });
      return s.flight;
    }
    return Object.freeze({view,activate,invalidate,enable,queue,writeLocal,reloadLocal,pause,resume,flush});
  }
  function previewLegacy(storage) {
    const chapters = [], labs = [];
    let chapterWarning = false, labWarning = false;
    try {
      const raw = storage.getItem('java-campus-v1');
      if (raw !== null) {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data) ||
            (Object.hasOwn(data,'done') && (!Array.isArray(data.done) ||
              data.done.some(n => !Number.isInteger(n) || n < 1 || n > 7)))) fail();
        chapters.push(...[...new Set(data.done || [])].sort((a,b)=>a-b));
      }
    } catch { chapterWarning = true; }
    try {
      for (let n=1;n<=8;n++) {
        const raw = storage.getItem('masar-java-lab-'+n);
        if (raw === 'passed') labs.push(n);
        else if (raw !== null) labWarning = true;
      }
    } catch { labs.length = 0; labWarning = true; }
    return {chapters,labs,chapterWarning,labWarning};
  }
  return Object.freeze({createEngine,createIndexedStore,createWebLock,deriveKey,previewLegacy,
    pure:Object.freeze({validate,fresh,enqueue,effective,reconcile})});
});
