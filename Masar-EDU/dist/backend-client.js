/* Phase 05.1 — same-origin, read-only system API. No student data. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MasarBackend = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const routes = Object.freeze({live:'/health/live', ready:'/health/ready', status:'/api/v1/system/status', version:'/api/v1/system/version', capabilities:'/api/v1/system/capabilities'});
  const capabilities = Object.freeze(['backend','database','authentication','cloudSync','remoteExecution']);
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const safeId = v => typeof v === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(v) ? v : null;
  const boundedText = v => typeof v === 'string' && v.length > 0 && v.length <= 100;
  function valid(key, v, status) {
    if (!object(v)) return false;
    switch (key) {
      case 'live': return status === 200 && v.status === 'ok';
      case 'ready': {
        if (!object(v.checks) || v.checks.configuration !== 'ok') return false;
        const database = v.checks.database;
        if (!['disabled','checking','ready','unavailable'].includes(database)) return false;
        if (status === 200) {
          return v.status === 'ready' &&
            v.checks.application === 'ok' &&
            (database === 'disabled' || database === 'ready');
        }
        return status === 503 &&
          v.status === 'not_ready' &&
          v.checks.application === 'unavailable';
      }
      case 'status': return status === 200 && v.status === 'ok' && v.apiVersion === 'v1' && Number.isSafeInteger(v.uptimeSeconds) && v.uptimeSeconds >= 0;
      case 'version': return status === 200 && boundedText(v.application) && boundedText(v.version) && v.apiVersion === 'v1';
      case 'capabilities': return status === 200 && v.backend === true && capabilities.every(k => typeof v[k] === 'boolean');
      default: return false;
    }
  }
  class ApiError extends Error {
    constructor(code, status = null, requestId = null) {
      super(code); this.name = 'MasarApiError'; this.code = code; this.status = status; this.requestId = safeId(requestId);
    }
  }
  function createClient({fetchImpl = (...args) => globalThis.fetch(...args), timeoutMs = 3500, clock = () => globalThis.performance.now()} = {}) {
    async function request(key, {signal} = {}) {
      if (!Object.hasOwn(routes, key)) throw new ApiError('UNKNOWN_ROUTE');
      const controller = new AbortController();
      let timedOut = false, status = null, requestId = null;
      const abort = () => controller.abort();
      if (signal?.aborted) throw new ApiError('CANCELLED');
      signal?.addEventListener('abort', abort, {once:true});
      const started = clock();
      const timer = setTimeout(() => {timedOut = true; controller.abort();}, timeoutMs);
      try {
        const res = await fetchImpl(routes[key], {method:'GET', headers:{Accept:'application/json'}, credentials:'same-origin', cache:'no-store', redirect:'error', signal:controller.signal});
        status = res.status; requestId = safeId(res.headers.get('x-request-id'));
        if (status === 404) throw new ApiError('NOT_FOUND',status,requestId);
        if (status === 429) throw new ApiError('RATE_LIMITED',status,requestId);
        if (status === 403) throw new ApiError('FORBIDDEN',status,requestId);
        if (status !== 200 && status !== 503) throw new ApiError('HTTP_ERROR',status,requestId);
        if (!/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type') || '')) throw new ApiError('INVALID_RESPONSE',status,requestId);
        let data;
        try {data = await res.json();} catch (e) {if (controller.signal.aborted) throw e; throw new ApiError('INVALID_RESPONSE',status,requestId);}
        if (controller.signal.aborted) throw new ApiError('CANCELLED');
        if (valid(key,data,status)) return Object.freeze({data,status,requestId,latencyMs:Math.max(0,Math.round(clock()-started))});
        if (status === 503) throw new ApiError(data?.error?.code === 'BACKEND_UNAVAILABLE' ? 'BACKEND_UNAVAILABLE' : 'UNAVAILABLE',status,requestId);
        throw new ApiError('INVALID_RESPONSE',status,requestId);
      } catch (err) {
        if (timedOut) throw new ApiError('TIMEOUT',status,requestId);
        if (controller.signal.aborted) throw new ApiError('CANCELLED',status,requestId);
        if (err instanceof ApiError) throw err;
        throw new ApiError('NETWORK_ERROR',status,requestId);
      } finally {clearTimeout(timer); signal?.removeEventListener('abort',abort);}
    }
    return Object.freeze({request});
  }
  const unreachable = new Set(['NETWORK_ERROR','TIMEOUT','BACKEND_UNAVAILABLE','UNAVAILABLE','NOT_FOUND']);
  function classify(results, keys) {
    if (keys.every(k => results[k]?.ok && results[k].value.status === 200)) return 'connected';
    if (keys.every(k => !results[k]?.ok && unreachable.has(results[k]?.error?.code))) return 'disconnected';
    return 'degraded';
  }
  function createMonitor({client = createClient(), full = false, now = Date.now, intervalMs = 30000, retryMs = 10000, maxRetryMs = 60000, onChange = () => {}} = {}) {
    const keys = full ? Object.keys(routes) : ['live','ready'];
    let state = Object.freeze({state:'connecting',checking:false,results:{},lastChecked:null,lastSuccess:null});
    let timer, controller, pending, active = false, failures = 0, started = false;
    const update = patch => {state = Object.freeze({...state,...patch}); onChange(state);};
    function refresh() {
      if (!active) return Promise.resolve(state);
      if (pending) return pending;
      clearTimeout(timer);
      const current = new AbortController(); controller = current;
      // Register the in-flight promise before notifying observers.
      pending = Promise.resolve().then(async () => {
        if (!active || current.signal.aborted || controller !== current) return state;
        const entries = await Promise.all(keys.map(async key => {
          try {return [key,{ok:true,value:await client.request(key,{signal:current.signal})}];}
          catch (error) {return [key,{ok:false,error:error instanceof ApiError ? error : new ApiError('NETWORK_ERROR')}];}
        }));
        if (!active || current.signal.aborted || controller !== current) return state;
        const results = Object.fromEntries(entries), next = classify(results,keys), checked = now();
        failures = next === 'connected' ? 0 : Math.min(failures+1,6);
        update({state:next,checking:false,results,lastChecked:checked,lastSuccess:next === 'connected' ? checked : state.lastSuccess});
        return state;
      }).finally(() => {
        if (controller !== current) return;
        pending = null; controller = null;
        if (active) timer = setTimeout(refresh,failures ? Math.min(maxRetryMs,retryMs * 2 ** (failures-1)) : intervalMs);
      });
      const flight = pending;
      update({checking:true,state:state.state === 'disconnected' ? 'reconnecting' : state.state});
      return flight;
    }
    function start() {
      if (active) return pending || Promise.resolve(state);
      active=true;
      // Results from a hidden page may no longer describe the server.
      if (started) state=Object.freeze({...state,state:state.state==='disconnected'||state.state==='reconnecting'?'disconnected':'connecting',results:{},checking:false});
      started=true;
      return refresh();
    }
    function stop() {
      if (!active) return;
      active=false; clearTimeout(timer); controller?.abort(); controller=null; pending=null; update({checking:false});
    }
    return Object.freeze({start,stop,refresh,getSnapshot:()=>state});
  }
  function resolveDatabaseState(snapshot) {
    if (snapshot?.checking) return 'checking';
    const entry = snapshot?.results?.ready;
    if (!entry?.ok) return 'unknown';
    const response = entry.value;
    if (!valid('ready', response?.data, response?.status)) {
      return 'unknown';
    }
    return response.data.checks.database;
  }
  return Object.freeze({routes,capabilities,ApiError,createClient,createMonitor,classify,resolveDatabaseState});
});
