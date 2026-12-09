from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, re
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 page=None; store={}; errors=[]
 def goto(path,query='?lang=en'):
  global page,store
  if page:
   store=page.evaluate('window.__testStore');page.close()
  page=browser.new_page(viewport={'width':1440,'height':950});page.on('pageerror',lambda e:errors.append(str(e)))
  html=(root/'dist'/path.strip('/')/'index.html').read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);styles=re.findall(r'<link rel="stylesheet" href="/([^"]+)">',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html)
  page.set_content(html);page.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});if(!crypto.randomUUID)crypto.randomUUID=()=>String(Date.now())+Math.random();}',store)
  for name in styles:page.add_style_tag(content=(root/'dist'/name).read_text())
  for name in scripts:page.add_script_tag(content=(root/'dist'/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps(query)).replace('location.reload();','void 0;'))
  page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
 goto('/planner/');r=page.locator('#planner-root');assert r.locator('h1').inner_text()=='Smart Study Planner'
 r.get_by_role('button',name='Create plan',exact=True).click();
 for cap in r.locator('input[type=number]').all():
  if cap.input_value()!='0':cap.fill('165')
 r.get_by_role('button',name='Preview plan').click();assert r.get_by_text('Total availability',exact=True).count()==1;r.get_by_role('button',name='Activate plan').click();assert r.get_by_text('Daily & weekly goals').count()==1
 read="JSON.parse(localStorage.getItem('masar-study-planner-v1'))"; plan=page.evaluate(read+'.plans[0]');assert len(plan['tasks'])>0
 r.get_by_role('button',name='Calendar',exact=True).click();assert r.locator('.sp-calendar button').count()==7
 r.locator('.sp-panel select').first.select_option('month');assert 28<=r.locator('.sp-calendar button').count()<=31
 r.locator('.sp-panel select').first.select_option('list');assert r.locator('.sp-calendar button').count()==7
 r.locator('.sp-panel select').first.select_option('week')
 candidate=page.evaluate("(()=>{const p=MasarPlanner.read(localStorage).plans[0];return p.tasks.find(t=>t.kind==='lesson'&&t.date&&MasarPlanner.moveOptions(p,t.id).length)})()")
 assert candidate, "No movable task in test fixture"
 if candidate:
  r.locator('input[type=date]').first.fill(candidate['date']);r.locator('input[type=date]').first.dispatch_event('change')
  taskrow=r.locator('.sp-task').filter(has_text='Lesson review').filter(has=r.locator('.sp-move')).first
  # find the particular task by its chapter label and inspect its available dates
  taskrow=r.locator('.sp-task').filter(has_text=page.evaluate("n=>MasarAnalyticsMeta.chapters[n-1][1]",candidate['chapter'])).first
  taskrow.locator('summary').click();dest=taskrow.locator('select').input_value();taskrow.get_by_role('button',name='Confirm move').click()
  assert page.evaluate("id=>MasarPlanner.read(localStorage).plans[0].tasks.find(t=>t.id===id).date",candidate['id'])==dest
  assert r.get_by_text('Task moved to '+dest).count()==1
 r.get_by_role('button',name='Focus',exact=True).click();r.get_by_role('button',name='Start',exact=True).click();r.get_by_role('button',name='Pause',exact=True).click();assert page.evaluate(read+'.timer.started') is None
 goto('/planner/');r=page.locator('#planner-root');r.get_by_role('button',name='Focus',exact=True).click();assert r.get_by_role('button',name='Resume',exact=True).count()==1;page.on('dialog',lambda d:d.accept());r.get_by_role('button',name='Cancel timer').click()
 r.get_by_role('button',name='Progress & reports',exact=True).click();
 with page.expect_download() as dl:r.get_by_role('button',name='JSON',exact=True).click()
 report=json.loads(Path(dl.value.path()).read_text());assert report['total']==len(plan['tasks']);assert report['focusSeconds']==0
 with page.expect_download() as dl:r.get_by_role('button',name='CSV',exact=True).click()
 assert dl.value.suggested_filename=='masar-study-plan.csv';page.evaluate('window.print=()=>window.__printed=!!document.querySelector("#planner-root.sp-print")');r.get_by_role('button',name='PDF / Print').click();assert page.evaluate('window.__printed')
 # Real planner link -> adaptive session -> answer -> finished record. Set a 5-min fixture task before linking.
 task=next(x for x in plan['tasks'] if x['kind']=='practice');tid=task['id']
 page.evaluate('id=>{const s=MasarPlanner.read(localStorage);const p=s.plans[0];p.tasks.find(t=>t.id===id).minutes=5;localStorage.setItem(MasarPlanner.KEY,JSON.stringify(s));}',tid)
 goto('/learn/','?lang=en&plannerTask='+tid);r=page.locator('#adaptive-root');assert r.get_by_text('Set up a practice session').count()==1
 assert r.locator('select').nth(0).input_value()==task['mode'];assert r.locator('select').nth(2).input_value()==str(task['chapter']);assert r.locator('select').nth(3).input_value()==task['concept'];assert r.locator('select').nth(1).input_value()=='5';r.get_by_role('button',name='Start practice').click();ad="JSON.parse(localStorage.getItem('masar-adaptive-learning-v1')).sessions.at(-1)";assert page.evaluate(ad+'.plannerTask')==tid
 for i in range(2):
  q=page.evaluate("(()=>{const s="+ad+";return MasarAdaptive.catalog(MasarAnalyticsMeta,masarAdvancedQuestions,masarCodingQuestions).find(q=>q.qid===s.current?.qid)})()")
  if not q:break
  if q.get('choices') and isinstance(q.get('answer'),str):r.get_by_text(q['answer'],exact=True).last.click()
  elif q['type'] in ['fill','output','short']:r.locator('.ae-text').fill(str(q['answer']))
  else:
   r.get_by_role('button',name='Skip question').click()
   if r.get_by_role('button',name='View report').count():r.get_by_role('button',name='View report').click();break
   if r.get_by_role('button',name='Next question').count():r.get_by_role('button',name='Next question').click()
   continue
  r.get_by_role('button',name='Check answer').click()
  if r.get_by_role('button',name='View report').count():r.get_by_role('button',name='View report').click();break
  r.get_by_role('button',name='Next question').click()
 session=page.evaluate(ad);assert session['status']=='completed' and any(a['outcome']!='skip' for a in session['attempts']),session
 goto('/planner/');r=page.locator('#planner-root');assert page.evaluate(read+'.plans[0].tasks.find(x=>x.id==='+json.dumps(tid)+').status')=='done'
 goto('/planner/','?lang=ar');r=page.locator('#planner-root');assert r.get_attribute('dir')=='rtl';page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1');r.get_by_role('button',name='التقويم',exact=True).click();assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1');assert not errors,errors
 browser.close();print('Planner Chromium: creation, preview, calendar views and task movement, focus pause/resume after reload, JSON/CSV, print trigger, actual linked adaptive session, return and evidence-based completion, Arabic and mobile passed (isolated browser storage).')
