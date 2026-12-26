"""Browser DOM + unchanged Node Runner/bridge + controllable HTTP API fixture.
The fixture deliberately simulates Fastify contracts; run the manual smoke test
against the actual backend too. Requires playwright and Chromium, ports 5500/3001 free.
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
import json, os, subprocess, time, re
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:5500'
MODE = 'online'
CAPS = dict(backend=True, database=False, authentication=False, cloudSync=False, remoteExecution=False)
class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        responses = {'/health/live': {'status':'ok'}, '/health/ready': {'status':'ready','checks':{'configuration':'ok','application':'ok','database':'disabled'}}, '/api/v1/system/status': {'status':'ok','apiVersion':'v1','uptimeSeconds':3724}, '/api/v1/system/version': {'application':'Masar EDU','version':'2.19.0','apiVersion':'v1'}, '/api/v1/system/capabilities': CAPS}
        body=responses.get(self.path); status=200 if body else 404
        if MODE=='degraded' and self.path=='/health/ready':
            status=503; body={'status':'not_ready','checks':{'configuration':'ok','application':'unavailable','database':'unavailable'}}
        if MODE in ('db_ready','db_checking','degraded'):
            if self.path=='/api/v1/system/capabilities':
                body=dict(CAPS,database=True,authentication=True,cloudSync=MODE=='db_ready')
            if self.path=='/health/ready' and MODE=='db_ready':
                status=200
                body={'status':'ready','checks':{'configuration':'ok','application':'ok','database':'ready'}}
            if self.path=='/health/ready' and MODE=='db_checking':
                status=503
                body={'status':'not_ready','checks':{'configuration':'ok','application':'unavailable','database':'checking'}}
        if MODE=='limited' and self.path=='/api/v1/system/version':
            status=429; body={'error':{'code':'RATE_LIMITED','message':'private upstream message','requestId':'fixture-123'}}
        self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('X-Request-Id','fixture-123'); self.end_headers(); self.wfile.write(json.dumps(body).encode())

def start_fixture():
    s=ThreadingHTTPServer(('127.0.0.1',3001),Fixture); Thread(target=s.serve_forever,daemon=True).start(); return s

server = start_fixture()
runner = subprocess.Popen(['node','runner.cjs'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
try:
    for _ in range(60):
        if runner.poll() is not None: raise RuntimeError(runner.communicate()[0].decode())
        try:
            with urlopen(BASE+'/health/live',timeout=.5) as r:
                if r.status==200: break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('Runner did not start')
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1440,'height':950}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        # Use the same offline DOM-loading approach as the existing UI tests.
        # API requests are forwarded to the real local Node bridge by the harness.
        # This is necessary on runners where Chromium loopback navigation is blocked.
        def bridge_fetch(path):
            assert path in ['/health/live','/health/ready','/api/v1/system/status','/api/v1/system/version','/api/v1/system/capabilities']
            try: res=urlopen(BASE+path,timeout=4)
            except HTTPError as exc: res=exc
            with res: return dict(status=res.status,body=res.read().decode(),headers=dict(res.headers))
        page.expose_function('__bridgeFetch',bridge_fetch)
        store={}
        def goto(path,lang):
            previous=page.evaluate('window.__testStore || {}');store.update(previous)
            # Clear previous script lexical bindings by navigating to about:blank.
            page.goto('about:blank')
            html=(ROOT/'dist'/path.strip('/')/'index.html').read_text(encoding='utf-8')
            scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html)
            styles=re.findall(r'<link rel="stylesheet" href="/([^"]+)">',html)
            html=re.sub(r'<script defer src="[^"]+"></script>|<link rel="stylesheet" href="[^"]+">','',html)
            page.set_content(html)
            page.evaluate(r"""data=>{window.__testStore=data;Object.defineProperty(window,'localStorage',{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});const original=window.fetch;window.fetch=async(path,opts)=>{if(typeof path==='string'&&(/^\/health\//.test(path)||/^\/api\/v1\/system\//.test(path))){const r=await window.__bridgeFetch(path);return new Response(r.body,{status:r.status,headers:r.headers});}return original(path,opts);};if(!crypto.randomUUID)crypto.randomUUID=()=>String(Date.now())+Math.random();}""",store)
            for name in styles:page.add_style_tag(content=(ROOT/'dist'/name).read_text(encoding='utf-8'))
            for name in scripts:page.add_script_tag(content=(ROOT/'dist'/name).read_text(encoding='utf-8').replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?lang='+lang)).replace('location.reload();','void 0;'))
            page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
        goto('/system-health/','en'); root=page.locator('#backend-health'); badge=page.locator('[data-backend-indicator]')
        db_badge=page.locator('[data-database-indicator]')
        db_panel=page.locator('#database-status')
        expect(root).to_have_attribute('data-state','connected'); expect(root.get_by_role('heading',name='System Health')).to_be_visible(); expect(root.get_by_text('1h 2m 4s')).to_be_visible(); expect(root.get_by_text('2.19.0',exact=True)).to_be_visible(); assert root.get_by_text('Not implemented',exact=True).count()==2; assert root.locator('.bh-route').count()==5
        expect(db_badge).to_have_attribute('data-state','disabled')
        expect(db_panel).to_have_attribute('data-state','disabled')
        expect(db_badge.locator('strong')).to_have_text('Database')
        expect(db_panel.get_by_role('heading',name='Database Status')).to_be_visible()
        expect(root.get_by_text('Not configured',exact=True)).to_be_visible()
        sync_cap = root.locator('.bh-cap').filter(has_text='Chapter and lab sync (pilot)')
        expect(sync_cap.locator('.bh-result')).to_have_text('Not available')
        page.evaluate("localStorage.setItem('masar-health-test-sentinel','unchanged')")
        if os.environ.get('MASAR_HEALTH_SCREENSHOT'): page.screenshot(path=os.environ['MASAR_HEALTH_SCREENSHOT'],full_page=True)
        # Resume from a hidden tab must discard stale live metrics immediately.
        stale=page.evaluate('''() => {const root=document.querySelector('#backend-health');Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));const snapshot={state:root.dataset.state,values:[...root.querySelectorAll('.bh-value')].map(x=>x.textContent)};delete document.visibilityState;return snapshot;}''')
        assert stale=={'state':'connecting','values':['—']*4},stale
        expect(root).to_have_attribute('data-state','connected')
        # Keyboard focus remains on refresh while requests are pending.
        refresh=root.get_by_role('button',name='Refresh checks');refresh.focus();refresh.press('Enter');expect(refresh).to_be_focused();expect(refresh).to_have_attribute('aria-disabled','false');expect(refresh).to_be_focused()
        MODE='db_ready'
        refresh.click()
        expect(db_badge).to_have_attribute('data-state','ready')
        expect(db_panel).to_have_attribute('data-state','ready')
        expect(sync_cap.locator('.bh-result')).to_have_text('Available')
        expect(root.get_by_text('Configured',exact=True)).to_be_visible()
        expect(refresh).to_have_attribute('aria-disabled','false')

        MODE='db_checking'
        refresh.click()
        expect(root).to_have_attribute('data-state','degraded')
        expect(refresh).to_have_attribute('aria-disabled','false')
        expect(db_badge).to_have_attribute('data-state','checking')
        expect(db_panel).to_have_attribute('data-state','checking')
        expect(root.get_by_text('Configured',exact=True)).to_be_visible()

        MODE='degraded'; root.get_by_role('button',name='Refresh checks').click(); expect(root).to_have_attribute('data-state','degraded'); expect(root.get_by_text('Application is not ready.')).to_be_visible(); expect(badge).to_have_attribute('data-state','degraded')
        expect(db_badge).to_have_attribute('data-state','unavailable')
        expect(db_panel).to_have_attribute('data-state','unavailable')
        expect(sync_cap.locator('.bh-result')).to_have_text('Not available')
        MODE='limited'; root.get_by_role('button',name='Refresh checks').click(); expect(root.get_by_text('Too many requests; try again later.')).to_be_visible(); expect(root.get_by_text('Request ID: fixture-123')).to_be_visible(); assert 'private upstream message' not in root.inner_text()
        MODE='online'; root.get_by_role('button',name='Refresh checks').click(); expect(root).to_have_attribute('data-state','connected'); server.shutdown(); server.server_close(); server=None
        root.get_by_role('button',name='Refresh checks').click(); expect(root).to_have_attribute('data-state','disconnected'); assert root.locator('.bh-value').all_inner_texts()==['—']*4; assert page.evaluate("localStorage.getItem('masar-health-test-sentinel')")=='unchanged'
        expect(db_badge).to_have_attribute('data-state','unknown')
        expect(db_panel).to_have_attribute('data-state','unknown')
        # Actual upstream TCP outage, not a browser interception. Automatic retry must recover.
        server=start_fixture(); expect(root).to_have_attribute('data-state','connected',timeout=25000)
        expect(db_badge).to_have_attribute('data-state','disabled')
        expect(db_panel).to_have_attribute('data-state','disabled')
        goto('/system-health/','ar'); expect(root).to_have_attribute('dir','rtl'); expect(root).to_have_attribute('data-state','connected'); page.set_viewport_size({'width':390,'height':844}); assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'); expect(root.get_by_role('heading',name='حالة النظام')).to_be_visible()
        expect(db_badge).to_have_attribute('data-state','disabled')
        expect(db_panel).to_have_attribute('data-state','disabled')
        expect(db_badge.locator('strong')).to_have_text('\u0642\u0627\u0639\u062f\u0629 \u0627\u0644\u0628\u064a\u0627\u0646\u0627\u062a')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        if os.environ.get('MASAR_HEALTH_MOBILE_SCREENSHOT'): page.screenshot(path=os.environ['MASAR_HEALTH_MOBILE_SCREENSHOT'],full_page=True)
        server.shutdown();server.server_close();server=None
        page.set_viewport_size({'width':1440,'height':950}); goto('/','en'); expect(badge).to_have_attribute('data-state','disconnected'); expect(page.locator('[data-welcome-terminal]')).to_be_visible(); page.locator('[data-welcome-run]').click(); assert page.locator('[data-welcome-output]').inner_text()
        goto('/exam/','en'); expect(badge).to_have_attribute('data-state','disconnected'); expect(page.locator('#advanced-exam')).to_be_visible(); assert page.locator('#advanced-exam').inner_text().strip()
        goto('/planner/','en'); expect(badge).to_have_attribute('data-state','disconnected'); expect(page.locator('#planner-root').get_by_role('heading',name='Smart Study Planner')).to_be_visible()
        assert page.evaluate("localStorage.getItem('masar-health-test-sentinel')")=='unchanged'; assert not errors,errors
        browser.close()
    print('PASS: 5 routes, metrics/capabilities, degraded, 429, real bridge outage, automatic recovery, Arabic/mobile, offline home/exam/planner, no uncaught JS errors.')
finally:
    runner.terminate()
    try:runner.wait(timeout=5)
    except subprocess.TimeoutExpired:runner.kill();runner.wait()
    if server:server.shutdown();server.server_close()
