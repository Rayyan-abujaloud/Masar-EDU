"""Native Chromium IndexedDB, transaction and Web Locks checks (isolated origin)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

dist = Path(__file__).resolve().parents[1] / 'dist'
origin = 'http://127.0.0.1:5500'
html = '<!doctype html><script src="/auth-client.js"></script><script src="/learning-sync-engine.js"></script>'
A = '11111111-1111-4111-8111-111111111111'
B = '22222222-2222-4222-8222-222222222222'


def route_request(route):
    path = route.request.url.removeprefix(origin)
    if path == '/sync-fixture/':
        return route.fulfill(content_type='text/html', body=html)
    if path in ['/auth-client.js', '/learning-sync-engine.js']:
        return route.fulfill(content_type='application/javascript', path=dist / path[1:])
    return route.abort()


with sync_playwright() as p:
    path = os.environ.get('CHROMIUM_PATH')
    if not path and not Path(p.chromium.executable_path).exists() and Path('/usr/bin/chromium').exists():
        path = '/usr/bin/chromium'
    browser = p.chromium.launch(executable_path=path or p.chromium.executable_path,
                                args=['--no-sandbox'])
    context = browser.new_context()
    context.route(origin + '/**', route_request)
    a, b = context.new_page(), context.new_page()
    errors = []
    for page in (a, b):
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(origin + '/sync-fixture/')
        assert page.evaluate("isSecureContext && !!crypto.subtle && !!navigator.locks")
        page.evaluate('''async ([a,b]) => {
          window.keys = await Promise.all([a,b].map(id=>MasarLearningSync.deriveKey(id)));
          window.store = MasarLearningSync.createIndexedStore();
          window.pure = MasarLearningSync.pure;
          window.empty = {revision:0,completedChapters:[],passedLabs:[]};
        }''', [A, B])
    keys = a.evaluate('keys')
    assert keys == b.evaluate('keys') and keys[0] != keys[1]
    import hashlib
    assert keys[0] == hashlib.sha256(('masar-learning-sync:v1:' + A).encode()).hexdigest()
    assert a.evaluate('store.read(keys[0])') is None
    a.evaluate('store.update(keys[0],()=>pure.fresh(empty,0))')
    # Start concurrent RMW operations from two real documents.
    a.evaluate('''() => { window.pendingWrite = store.update(keys[0],r=>pure.enqueue(r,[
      {kind:'chapter',number:1,completed:true}])); }''')
    b.evaluate('''store.update(keys[0],r=>pure.enqueue(r,[{kind:'lab',number:8,completed:true}]))''')
    a.evaluate('pendingWrite')
    record = b.evaluate('store.read(keys[0])')
    assert record['sequence'] == 2 and len(record['pending']) == 2
    assert b.evaluate('async()=>pure.effective(await store.read(keys[0]))') == {
        'revision': 0, 'completedChapters': [1], 'passedLabs': [8]}
    assert b.evaluate('store.read(keys[1])') is None

    # The lock is shared between pages, not just JavaScript instances.
    a.evaluate('''async () => {
      let entered; const ready=new Promise(r=>entered=r);
      const hold=new Promise(r=>window.releaseLock=r);
      window.lockTask=MasarLearningSync.createWebLock()(keys[0],()=>{entered();return hold;});
      await ready;
    }''')
    assert b.evaluate('''async()=> {
      try { await MasarLearningSync.createWebLock()(keys[0],()=>true); return false; }
      catch(e) { return e.syncCode==='busy'; }
    }''')
    assert b.evaluate('MasarLearningSync.createWebLock()(keys[1],()=>true)')
    a.evaluate('releaseLock()')
    a.evaluate('lockTask')
    assert b.evaluate('MasarLearningSync.createWebLock()(keys[0],()=>true)')
    assert b.evaluate('''async()=> {
      try { await store.update(keys[0],r=>({...r,sequence:-1})); return false; }
      catch { return true; }
    }''')
    assert b.evaluate('store.read(keys[0])') == record

    # Reload starts inert; account scope cannot be read before verification.
    a.reload()
    a.evaluate('''async ([a,b]) => {
      window.session = null; window.remoteReads=0;
      const client = {
        async getSession(){if(window.session==='offline')throw Error('offline');
          return window.session?{status:'authenticated',user:{id:window.session}}:{status:'guest'};},
        async getLearningProgress(id){window.remoteReads++;return {version:1,userId:id,revision:0,completedChapters:[],passedLabs:[]};},
      };
      window.engine=MasarLearningSync.createEngine({client});
      window.A=a; window.B=b;
    }''', [A, B])
    assert a.evaluate('engine.view().status') == 'unverified'
    assert a.evaluate("async()=>{window.session='offline';return (await engine.activate()).status}") == 'unavailable'
    assert not a.evaluate("'effective' in engine.view()")
    assert a.evaluate("async()=>{window.session=A;return (await engine.activate()).pendingCount}") == 2
    assert a.evaluate('engine.view().effective.passedLabs') == [8]
    assert a.evaluate("async()=>{window.session=B;return (await engine.activate()).status}") == 'device-only'
    assert not a.evaluate("'effective' in engine.view()")
    assert a.evaluate('remoteReads') == 0
    assert a.evaluate('localStorage.length===0 && sessionStorage.length===0')
    assert not errors, errors
    context.close()
    browser.close()
print('PASS: Native IndexedDB transactions, rollback, durable reload, opaque account keys, cross-tab locks and verified scope isolation')
