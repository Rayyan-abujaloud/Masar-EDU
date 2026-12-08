from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, re
root=Path(__file__).resolve().parents[1]
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':950});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));store={}
  def goto(path,lang):
   global page,store
   try:store=page.evaluate('window.__testStore') or store
   except:pass
   page.close();page=browser.new_page(viewport={'width':1440,'height':950});page.on('pageerror',lambda e:errors.append(str(e)))
   html=(root/'dist'/path.lstrip('/')/'index.html').read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);styles=re.findall(r'<link rel="stylesheet" href="/([^"]+)">',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html)
   page.set_content(html);page.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});if(!crypto.randomUUID)crypto.randomUUID=()=>String(Date.now())+Math.random();}',store)
   for name in styles:page.add_style_tag(content=(root/'dist'/name).read_text())
   for name in scripts:page.add_script_tag(content=(root/'dist'/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?lang='+lang)).replace('location.reload();','void 0;'))
   page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
  goto('/learn/','en');rootloc=page.locator('#adaptive-root');assert rootloc.locator('h1').inner_text()=='Adaptive Learning Center';assert rootloc.get_by_text('0 / 26',exact=True).count()==1
  rootloc.get_by_role('button',name='Mastery',exact=True).click();assert rootloc.locator('.ad-concept').count()==26
  rootloc.get_by_role('button',name='Learning map',exact=True).click();assert rootloc.locator('.ad-map-node').count()==26;assert rootloc.locator('.ad-graph-node').count()==26;rootloc.locator('.ad-graph-node').nth(1).click();assert rootloc.locator('.ad-graph-node[aria-pressed=true]').count()==1
  rootloc.get_by_role('button',name='Practice',exact=True).first.click();rootloc.locator('select').nth(2).select_option('1');rootloc.locator('select').nth(3).select_option('compiler');rootloc.locator('select').nth(1).select_option('5');assert rootloc.get_by_text('Eligible items',exact=True).count()==1;rootloc.get_by_role('button',name='Start practice').click()
  read="JSON.parse(localStorage.getItem('masar-adaptive-learning-v1'))";getq="(()=>{const s="+read+".sessions.at(-1);return MasarAdaptive.catalog(MasarAnalyticsMeta,masarAdvancedQuestions,masarCodingQuestions).find(q=>q.qid===s.current.qid)})()";q=page.evaluate(getq)
  assert rootloc.locator('[data-active-clock]').count()==1;page.wait_for_timeout(1200);rootloc.get_by_role('button',name='Pause',exact=True).click();assert page.evaluate(read+'.sessions.at(-1).paused') is True;rootloc.get_by_role('button',name='Resume session').click();assert page.evaluate(read+'.sessions.at(-1).paused') is False
  assert q['type'] in ['mcq','tf','output'];rootloc.get_by_role('button',name='Hint 0/2').click();assert rootloc.locator('.ad-hint').count()==1
  if q.get('choices'):rootloc.get_by_text(q['answer'],exact=True).click()
  else:rootloc.locator('.ae-text').fill(q['answer'])
  goto('/learn/','en');rootloc=page.locator('#adaptive-root');rootloc.get_by_role('button',name='Resume session').click();assert rootloc.locator('.ad-hint').count()==1
  rootloc.get_by_role('button',name='Check answer').click();assert rootloc.get_by_text('Assisted correct',exact=True).count()==1
  rootloc.get_by_role('button',name='Save to notebook').click();assert page.evaluate("JSON.parse(localStorage.getItem('masar-notebook-v1')).items.length")==1
  rootloc.get_by_role('button',name='Next question').click();q2=page.evaluate(getq);assert q2['qid']!=q['qid'];rootloc.get_by_role('button',name='Skip question').click();rootloc.get_by_role('button',name='View report').click();assert rootloc.get_by_text('Learning session report',exact=True).count()==1;assert page.evaluate(read+'.sessions[0].attempts.length')==2;assert rootloc.locator('.ad-difficulty-chart svg').count()==1;assert rootloc.locator('.ad-report-brand').count()==1
  goto('/progress/','en');assert page.locator('.an-stat .an-number').first.inner_text()=='1';assert page.locator('.an-stat .an-number').nth(1).inner_text()=='100%'
  goto('/learn/','ar');rootloc=page.locator('#adaptive-root');assert rootloc.get_attribute('dir')=='rtl';assert rootloc.locator('h1').inner_text()=='مركز التعلم التكيّفي'
  page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')
  goto('/learn/','en');rootloc=page.locator('#adaptive-root');rootloc.get_by_role('button',name='Practice',exact=True).first.click();rootloc.locator('select').nth(0).select_option('coding');rootloc.locator('select').nth(1).select_option('5');rootloc.locator('select').nth(2).select_option('3');rootloc.get_by_role('button',name='Start practice').click();cq=page.evaluate(getq);assert cq['type']=='coding';rootloc.locator('.cg-source').fill('public class Main {}')
  # Test transport failure and receipt handling with explicit mock, never production data.
  page.evaluate("()=>{MasarCoding.request=async()=>{throw Error('Runner unavailable in fixture')}}");rootloc.get_by_role('button',name='Check answer').click();assert rootloc.get_by_text('Attempt not recorded.',exact=False).count()==1;assert page.evaluate(read+'.sessions.at(-1).attempts.length')==0
  page.evaluate("()=>{MasarCoding.request=async(q,code,final)=>({final:true,fraction:.5,status:'partial',max:q.points,passed:1,total:2,rows:[{number:1,public:true,status:'passed',passed:true},{number:2,public:false,status:'wrong-answer',passed:false}]})}");rootloc.get_by_role('button',name='Check answer').click();assert rootloc.get_by_text('Partial credit',exact=True).count()==1;assert page.evaluate(read+'.sessions.at(-1).attempts[0].receipt.fraction')==.5;rootloc.get_by_role('button',name='View report').click();assert rootloc.get_by_text('Learning session report',exact=True).count()==1
  page.evaluate('window.print=()=>{window.__printed=!!document.querySelector("#adaptive-root.ad-print")}');rootloc.get_by_role('button',name='PDF / Print').click();assert page.evaluate('window.__printed');page.evaluate('window.dispatchEvent(new Event("afterprint"))')
  with page.expect_download() as dl:rootloc.get_by_role('button',name='JSON',exact=True).click()
  payload=json.loads(Path(dl.value.path()).read_text());assert payload['partial']==1 and 'answer' not in payload and 'receipt' not in payload;assert 'activeMs' in payload and len(payload['difficulty'])==1
  with page.expect_download() as dl:rootloc.get_by_role('button',name='CSV',exact=True).click()
  assert dl.value.suggested_filename=='masar-learning-report.csv'
  # Diagnostic report uses a genuine session with all questions skipped, must not claim a level.
  rootloc.get_by_role('button',name='Diagnostic',exact=True).click();rootloc.get_by_role('button',name='Start diagnostic').click();page.on('dialog',lambda d:d.accept());rootloc.get_by_role('button',name='End session').click();assert rootloc.get_by_text('Insufficient evidence',exact=True).count()==1
  assert not errors,errors
  browser.close();print('Adaptive Polish Chromium: graph nodes, session preview, pause/resume, difficulty chart, export metadata, incomplete diagnostic, generated HTML and scripts with isolated storage, 26 concepts/map, practice, hints, persisted draft after reload, grading, notebook, skip, report, analytics, Arabic and mobile, coding transport failure and simulated receipt, PDF trigger and CSV/JSON export passed.')
finally:pass
