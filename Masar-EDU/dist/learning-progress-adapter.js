'use strict';
// Existing device data belongs to the browser, not to an account.
(() => {
  const active = document.querySelector('[data-completion],[data-completion-tag],[data-lab-tag],[data-chapter-status],[data-lessons],[data-resume],[data-mark],[data-java-lab],[data-quiz],#student-account') ||
    /^\/exam\/java\/(?:index\.html)?$/.test(location.pathname);
  if (!active || !window.MasarLearningSync || !window.MasarAuthClient) return;
  const api = window.MasarAuthClient;
  const t = (ar,en) => typeof masarLanguage !== 'undefined' && masarLanguage === 'en' ? en : ar;
  const pathPattern = /^\/(?:chapters\/[1-7]|labs\/[1-8]|exam\/java(?:\/practice)?)\/$/;
  const blank = () => ({done:[],passed:[],score:null,last:null,started:false});
  function device() {
    const result = blank();
    try {
      const data = JSON.parse(localStorage.getItem('java-campus-v1') || '{}');
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        result.done = Array.isArray(data.done) ? [...new Set(data.done.filter(n=>Number.isInteger(n)&&n>=1&&n<=7))] : [];
        result.score = Number.isInteger(data.score)&&data.score>=0&&data.score<=12 ? data.score : null;
        const path = data.last?.path === '/exam/' ? '/exam/java/practice/' : data.last?.path;
        result.last = pathPattern.test(path||'') ? {path,y:Number.isFinite(data.last?.y)?Math.max(0,Math.min(data.last.y,1000000)):0} :
          Number.isInteger(data.recent)&&data.recent>=1&&data.recent<=7 ? {path:'/chapters/'+data.recent+'/',y:0} : null;
        result.started = data.started===true || !!result.last || !!result.done.length || result.score!==null;
      }
    } catch {}
    try { for(let n=1;n<=8;n++) if(localStorage.getItem('masar-java-lab-'+n)==='passed') result.passed.push(n); } catch {}
    return result;
  }
  let channel;
  try { channel = new BroadcastChannel('masar-learning-scope-v1'); } catch {}
  // Signals intentionally carry no identity, progress, account key or payload.
  function broadcast(kind) { try { channel?.postMessage(kind); } catch {} }
  let latestSession, sessionRequest, sessionEpoch=0, suspended = false, suspendedAt=0, disposed = false, activation = null;
  let mode = 'checking', epoch = 0, engineToken = -1, lastView = {status:'checking',enabled:false};
  let localDevice = null, syncTimer, waiters = [], reviewHold=false, retryAfter=0;
  const events = () => window.dispatchEvent(new Event('masar-progress-change'));
  const read = () => {
    if (mode==='device') return structuredClone(localDevice || device());
    if (mode==='account' && lastView.effective) {
      const l = lastView.local, e = lastView.effective;
      return {done:[...e.completedChapters],passed:[...e.passedLabs],score:l.score,last:structuredClone(l.last),
        started:l.started || !!l.last || l.score!==null || !!e.completedChapters.length || !!e.passedLabs.length};
    }
    return blank();
  };
  function getSession() {
    if (sessionRequest) return sessionRequest;
    const ticket=sessionEpoch;
    const request=api.getSession().then(s=>{
      if(ticket!==sessionEpoch)throw new Error('Session changed');
      const prior=latestSession;
      const changed=prior&&(prior.status!==s.status||prior.user?.id!==s.user?.id);
      const recovered=!prior&&s.status==='authenticated'&&mode==='device'&&['unavailable','unverified'].includes(lastView.status);
      if((changed||recovered) && !suspended && !disposed) {
        // A guest has no private account scope to revoke. Echoing an observed
        // guest -> authenticated transition here can cancel the other tab's
        // opt-in (and race its Web Lock). Explicit authStart/authEnd still
        // announce login/logout; invalidate peers when a verified scope changes.
        if(changed&&prior.status==='authenticated')broadcast('auth-end');
        if(mode!=='checking'){
          engine.invalidate('unverified');
          window.dispatchEvent(new Event('masar-auth-invalidate'));
          setTimeout(()=>{if(!suspended&&!disposed&&sessionEpoch===ticket){void activate(true);window.dispatchEvent(new Event('masar-auth-refresh'));}},0);
        }
      }
      latestSession=s;return s;
    }).finally(()=>{if(sessionRequest===request)sessionRequest=null;});
    sessionRequest=request;
    return request;
  }
  const engine = MasarLearningSync.createEngine({client:{...api,getSession},
    ...(channel?{}:{lock: Object.assign(async()=>{throw Error('Cross-tab coordination unavailable');},{available:false})}),notify(v) {
    const next = suspended || disposed || v.status==='checking' ? 'checking' :
      v.enabled && v.effective ? 'account' :
      v.authenticated && v.status!=='device-only' ? 'blocked' :
      ['device-only','guest','disabled','unavailable','unverified'].includes(v.status) ? 'device' : 'blocked';
    if (mode!==next || engineToken!==v.token) {
      mode=next;engineToken=v.token;epoch++;localDevice=null;
    }
    lastView=v;
    if(v.status==="review")reviewHold=true;
    if(v.status==="unavailable"&&v.enabled)retryAfter=Date.now()+5000;
    events();
    if (mode!=='checking') { const ready=waiters;waiters=[];for(const resolve of ready)resolve(); }
  }});
  const capture = () => mode==='account'||mode==='device' ? Object.freeze({epoch,mode,token:lastView.token}) : null;
  const owns = key => !!key && !disposed && !suspended && key.epoch===epoch && key.mode===mode && key.token===lastView.token;
  const ready = () => mode!=='checking' ? Promise.resolve() : new Promise(resolve=>waiters.push(resolve));
  const status = () => ({...structuredClone(lastView),mode,status:reviewHold&&mode==='account'&&!lastView.paused?'review':lastView.status});
  function announce(text) {
    const el=document.querySelector('[data-progress-feedback]');
    if(el) el.textContent=text;
  }
  function saveError() {
    announce(t('لم يُحفظ التقدّم. أعد المحاولة بعد التحقق من الحساب والتخزين.','Progress was not saved. Check the account and storage, then retry.'));
  }
  async function flush(manual=true) {
    if(manual){reviewHold=false;retryAfter=0;}
    else if(reviewHold||Date.now()<retryAfter)return status();
    const key=capture();
    if(!key||key.mode!=='account'||lastView.paused) return status();
    const before=lastView;
    try {
      await engine.flush(key.token);
      if(owns(key)&&(before.pendingCount!==lastView.pendingCount || before.confirmed?.revision!==lastView.confirmed?.revision))
        broadcast('progress');
    } catch { saveError(); }
    return status();
  }
  function schedule() {
    clearTimeout(syncTimer);
    if(mode==='account'&&!lastView.paused) {
      const key=capture();
      syncTimer=setTimeout(()=>{if(owns(key))void flush(false);},250);
    }
  }
  async function activate(force=false) {
    if(disposed||suspended) return status();
    if(activation&&!force) return activation;
    clearTimeout(syncTimer);
    const work=engine.activate().then(async v=>{
      if(v.enabled&&mode==='account'&&!v.paused&&!disposed&&!suspended&&v.token===lastView.token) await flush(false);
      return status();
    });
    activation=work;
    try { return await work; } finally { if(activation===work)activation=null; }
  }
  function invalidate() {
    clearTimeout(syncTimer);
    latestSession=null;sessionRequest=null;sessionEpoch++;activation=null;
    engine.invalidate('unverified');
  }
  function authStart() { suspended=true;suspendedAt=Date.now();reviewHold=false;retryAfter=0;invalidate();broadcast('auth-start'); }
  function authEnd(recheck=true) { suspended=false;reviewHold=false;retryAfter=0;invalidate();broadcast('auth-end');if(recheck)void activate(true); }
  function observeSession(session) {
    // Other account UI checks can observe a changed/expired cookie first.
    const prior=latestSession;
    if (!session) { if(!activation&&!suspended)invalidate(); return; }
    if(suspended||disposed) return;
    if(prior && (prior.status!==session.status || prior.user?.id!==session.user?.id)) {
      invalidate();
      if(prior.status==='authenticated')broadcast('auth-end');
      void activate(true);
    }
  }
  async function accountChange(key,fn,remote=false) {
    if(!owns(key)) {saveError();return false;}
    try {
      await fn(key.token);
      if(!owns(key))return false;
      broadcast('progress');
      if(remote)schedule();
      return true;
    } catch {if(owns(key))saveError();return false;}
  }
  function deviceChange(key,fn,lab) {
    if(!owns(key)) {saveError();return false;}
    const r=localDevice||device(); fn(r);
    try {
      if(lab) localStorage.setItem('masar-java-lab-'+lab,'passed');
      else { const {passed,...basic}=r; localStorage.setItem('java-campus-v1',JSON.stringify(basic)); }
      localDevice=null;events();return true;
    } catch {localDevice=r;events();saveError();return false;}
  }
  function setChapter(n,completed,key=capture()) {
    if(!Number.isInteger(n)||n<1||n>7||typeof completed!=='boolean') return Promise.resolve(false);
    if(key?.mode==='device') return Promise.resolve(deviceChange(key,r=>{r.done=completed?[...new Set([...r.done,n])]:r.done.filter(x=>x!==n);r.started=true;}));
    return accountChange(key,token=>engine.queue([{kind:'chapter',number:n,completed}],token),true);
  }
  function passLab(n,key=capture()) {
    if(!Number.isInteger(n)||n<1||n>8)return Promise.resolve(false);
    if(key?.mode==='device')return Promise.resolve(deviceChange(key,r=>{r.passed=[...new Set([...r.passed,n])];},n));
    return accountChange(key,token=>engine.queue([{kind:'lab',number:n,completed:true}],token),true);
  }
  function writeLocal(patch,key=capture()) {
    if(key?.mode==='device')return Promise.resolve(deviceChange(key,r=>Object.assign(r,patch)));
    return accountChange(key,token=>engine.writeLocal(patch,token));
  }
  async function enable() {
    const key=capture();
    if(!key||key.mode!=='device'||lastView.status!=='device-only')return status();
    try { await engine.enable(key.token); if(lastView.enabled)broadcast('scope-change'); }
    catch{saveError();}
    return status();
  }
  async function pause() {
    const key=capture();if(!key||key.mode!=='account')return status();
    clearTimeout(syncTimer);
    try{await engine.pause(key.token);broadcast('progress');}catch{saveError();}
    return status();
  }
  async function resume() {
    const key=capture();if(!key||key.mode!=='account')return status();
    try{await engine.resume(key.token);broadcast('progress');}catch{saveError();}
    return status();
  }
  function preview() { return MasarLearningSync.previewLegacy(localStorage); }
  async function copy(changes) {
    const key=capture();
    if(!key||key.mode!=='account'||lastView.paused||!changes.length)return false;
    const eligible=preview();
    if(changes.some(c=>c.completed!==true||!(c.kind==='chapter'?eligible.chapters:c.kind==='lab'?eligible.labs:[]).includes(c.number)))return false;
    try {
      // A fresh verified GET, not the cached preview, is required before copy.
      const refreshed=await engine.flush(key.token);
      if(!owns(key)||refreshed.status!=='synced')return false;
      const added=changes.filter(c=>!(c.kind==='chapter'?refreshed.confirmed.completedChapters:refreshed.confirmed.passedLabs).includes(c.number));
      if(added.length)await engine.queue(added,key.token);
      if(!owns(key))return false;
      const result=added.length?await engine.flush(key.token):refreshed;
      if(owns(key))broadcast('progress');
      return owns(key)&&result.status==='synced'&&changes.every(c=>
        (c.kind==='chapter'?result.confirmed.completedChapters:result.confirmed.passedLabs).includes(c.number));
    } catch {saveError();return false;}
  }
  channel?.addEventListener('message',e=>{
    if(e.data==='auth-start'){suspended=true;suspendedAt=Date.now();reviewHold=false;retryAfter=0;invalidate();window.dispatchEvent(new Event('masar-auth-invalidate'));return;}
    if(e.data==='auth-end'){suspended=false;reviewHold=false;retryAfter=0;invalidate();void activate(true);window.dispatchEvent(new Event('masar-auth-refresh'));return;}
    if(e.data==='scope-change'&&!suspended&&!disposed){void activate(true);return;}
    if(e.data==='progress'&&!suspended&&!disposed) {
      // Read only this verified account. Do not flush in response to another tab.
      const key=capture();
      if(key?.mode==='account')void engine.reloadLocal(key.token).catch(()=>{});

    }
  });
  window.addEventListener('storage',e=>{
    if(mode==='device'&&(e.key===null||e.key==='java-campus-v1'||e.key?.startsWith('masar-java-lab-'))){localDevice=null;events();}
  });
  window.addEventListener('online',()=>{if(!disposed&&!suspended)void activate(true);});
  window.addEventListener('pagehide',()=>{disposed=true;invalidate();});
  window.addEventListener('pageshow',e=>{if(e.persisted){disposed=false;suspended=false;void activate(true);}});
  function recheck() {
    if(suspended&&Date.now()-suspendedAt<12000)return Promise.resolve(status());
    if(suspended){suspended=false;window.dispatchEvent(new Event('masar-auth-refresh'));}
    reviewHold=false;retryAfter=0;return activate(true);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden||disposed)return;
    if(suspended){if(Date.now()-suspendedAt>=12000)void recheck();}
    else void activate(true);
  });
  window.MasarProgress=Object.freeze({read,status,capture,owns,ready,setChapter,passLab,writeLocal,
    enable,pause,resume,flush,recheck,preview,copy,authStart,authEnd,observeSession,getSession});
  void activate();
})();
