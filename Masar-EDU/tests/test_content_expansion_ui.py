"""Isolated Chromium using generated HTML and real browser scripts; no Docker endpoint."""
import os,pathlib,re,json
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]/'dist'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']); p=b.new_page(viewport={'width':1440,'height':950});errors=[];store={}
 def goto(route):
  global p,store
  try:store=p.evaluate('window.__testStore') or store
  except:pass
  p.close();p=b.new_page(viewport={'width':1440,'height':950});p.on('pageerror',lambda e:errors.append(str(e)));p.set_default_timeout(3500)
  path,_,query=route.partition('?');html=(ROOT/path.lstrip('/')/'index.html').read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);styles=re.findall(r'<link rel="stylesheet" href="/([^"]+)">',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html);p.set_content(html)
  p.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});}',store)
  for name in styles:p.add_style_tag(content=(ROOT/name).read_text())
  for name in scripts:p.add_script_tag(content=(ROOT/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?'+query if query else '')).replace('location.reload();','void 0;'))
  p.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
 goto('/chapters/7/?lang=en'); labs=p.locator('[data-methods-lab]');assert labs.locator('.methods-lab-panel').count()==5
 string=labs.locator('.methods-lab-panel').nth(0);assert '"ell"' in string.locator('pre').inner_text();string.locator('select').select_option('charAt');assert '"e"' in string.locator('pre').inner_text();string.locator('input[type=number]').first.fill('5');assert 'IndexOutOfBoundsException' in string.locator('pre').inner_text()
 math=labs.locator('.methods-lab-panel').nth(1);assert '→ -4' in math.locator('pre').inner_text();math.locator('select').select_option('ceil');assert '→ -4.0' in math.locator('pre').inner_text()
 call=labs.locator('.methods-lab-panel').nth(2);[call.get_by_role('button',name='Next').press('Enter') for _ in range(3)];assert 'main: c=6' in call.locator('pre').inner_text()
 swap=labs.locator('.methods-lab-panel').nth(3);[swap.get_by_role('button',name='Next').press('Enter') for _ in range(4)];assert 'main: a=30  b=45' in swap.locator('pre').inner_text() and 'swap: a=45  b=30' in swap.locator('pre').inner_text()
 overload=labs.locator('.methods-lab-panel').nth(4);overload.locator('select').select_option('add(2.5,3.5)');assert '6.0' in overload.locator('pre').inner_text()
 goto('/exam/java/?lang=en'); p.get_by_label('Concept',exact=True).select_option('math'); expected=p.evaluate("masarAdvancedQuestions.filter(q=>(MasarAnalyticsMeta.tags[q.reviewId||'advanced:'+q.id]||[]).includes('math')).length");assert f'{expected} / 320' in p.locator('.ae-panel').first.inner_text();p.get_by_label('Answer status',exact=True).select_option('correct');assert '0 / 320' in p.locator('.ae-panel').first.inner_text()
 goto('/exam/java/coding/?lang=en&analyticsChapter=7');assert '15 / 55' in p.locator('.ae-panel').first.inner_text();assert p.locator('.ae-mode').count()==12;p.get_by_role('button',name='Next',exact=True).click();assert p.locator('.ae-mode').count()==3;p.get_by_label('Challenge kind',exact=True).select_option('method');assert p.locator('.ae-mode').count()>0
 goto('/exam/java/traps/?lang=en');assert p.evaluate('masarTraps.length')==40;assert p.evaluate("MasarReview.record('trap:40',false,'trap','bad')");assert p.evaluate("MasarReview.list().some(r=>r.id==='trap:40')")
 goto('/learn/?lang=en');assert p.evaluate('MasarAdaptive.catalog(MasarAnalyticsMeta,masarAdvancedQuestions,masarCodingQuestions).length')==375
 goto('/chapters/7/?lang=ar');p.set_viewport_size({'width':390,'height':844});assert p.locator('[data-methods-lab] .methods-lab-panel').count()==5;assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
 assert not errors,errors;b.close()
print('Content expansion Chromium: five method visualizers, chapter and concept filters, status, pagination, new trap persistence, adaptive catalog and mobile layout passed.')
