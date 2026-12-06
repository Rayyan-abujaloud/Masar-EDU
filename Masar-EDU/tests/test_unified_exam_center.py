import re,json
from pathlib import Path
from playwright.sync_api import sync_playwright
# Isolated browser test: requires Python Playwright and a Chromium browser.
import os
root=Path(__file__).resolve().parents[1]/'dist'; store={}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']); page=b.new_page(viewport={'width':1440,'height':900}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def openpage(route):
  global store,page
  if page.locator('body').count():
   try: store=page.evaluate('window.__testStore') or store
   except:pass
  page.close();page=b.new_page(viewport={'width':1440,'height':900});page.on('pageerror',lambda e:errors.append(str(e)))
  path,_,query=route.partition('?');file=root/path.lstrip('/')/'index.html';html=file.read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html)
  page.set_content(html);page.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});}',store)
  for name in scripts:
   code=(root/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?'+query if query else ''))
   page.add_script_tag(content=code)
  page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
 def text(sel):return page.locator(sel).inner_text()
 openpage('/exam/');assert page.locator('.ec-tabs a').count()==5;assert page.locator('.ae-mode').count()==10;assert page.locator('.side-link[href="/exam/"]').count()==1;assert page.locator('.side-link[href="/review/"]').count()==0
 page.evaluate("localStorage.setItem('masar-java-bank-selection-v1',JSON.stringify({chapter:'1',kind:'trace',id:'1-1'}));localStorage.setItem('java-campus-v1',JSON.stringify({done:[1],score:9,started:true}));MasarReview.record('bank:1-3',false,'bank','javac');MasarReview.record('trap:1',false,'trap','wrong')")
 openpage('/exam/java/');assert page.evaluate("JSON.parse(localStorage.getItem('masar-unified-bank-v1')).id")== 'legacy-1-1';page.locator('.ae-answer .ae-text').fill('wrong');page.get_by_role('button',name='تحقق من الإجابة').click();assert '0 / 2' in text('.ae-bank-feedback');assert page.evaluate("MasarReview.list().some(r=>r.id==='bank:1-1')")
 page.locator('.ae-answer .ae-text').fill(' Hello, Java!  ');page.get_by_role('button',name='تحقق من الإجابة').click();assert '2 / 2' in text('.ae-bank-feedback');assert page.locator('.ae-bank-feedback .ae-table tr').count()>1
 page.get_by_label('الفصل',exact=True).select_option('all');page.get_by_label('نوع السؤال',exact=True).select_option('all');assert '146 / 146' in page.locator('.ae-panel').first.inner_text()
 page.get_by_label('الصعوبة',exact=True).select_option('5');assert '8 / 146' in page.locator('.ae-panel').first.inner_text();page.get_by_label('الصعوبة',exact=True).select_option('all');page.locator('.ae-search input').fill('Enter n and s');page.locator('.ae-search button').first.click();assert '1 / 146' in page.locator('.ae-panel').first.inner_text();cells=page.locator('.ae-answer .ae-cell');assert cells.count()==6;
 for i,v in enumerate(['37','2','3','9','0','15']):cells.nth(i).fill(v)
 page.get_by_role('button',name='تحقق من الإجابة').click();assert '3.33 / 4' in text('.ae-bank-feedback');assert page.locator('.ae-cell-ok').count()==5;assert page.locator('.ae-cell-bad').count()==1;assert page.evaluate("MasarReview.list().some(r=>r.id==='advanced:a61')")
 openpage('/exam/java/traps/');assert page.locator('.et-layout').count()==1;assert page.locator('[data-ec-tab="traps"]').get_attribute('aria-current')=='page'
 openpage('/review/');assert page.locator('.rv-layout').count()==1;assert page.locator('.side-link[href="/exam/"]').get_attribute('aria-current')=='page';assert page.evaluate('MasarReview.list().length')==4;page.locator('.rv-item').filter(has_text='Enter n and s').click();assert page.locator('.rv-panel .ae-cell').count()==6;
 for i,v in enumerate(['37','2','3','9','0','15']):page.locator('.rv-panel .ae-cell').nth(i).fill(v)
 page.get_by_role('button',name='تحقّق من الإجابة').click();assert '3.33 / 4' in text('.rv-feedback');assert page.locator('.ae-cell-ok').count()==5;assert page.locator('.ae-cell-bad').count()==1
 openpage('/exam/?tab=results');assert '9 / 12' in text('#advanced-exam');assert page.locator('[data-ec-tab="results"]').get_attribute('aria-current')=='page'
 openpage('/exam/java/practice/');assert page.locator('[data-question]').count()==12;assert page.locator('.ec-tabs a').count()==5
 openpage('/exam/java/simulator/');page.locator('.ae-mode').first.get_by_role('button').click();page.get_by_role('button',name='ابدأ الامتحان').click();assert page.locator('.ae-question').count()==1;assert page.evaluate("JSON.parse(localStorage.getItem('masar-advanced-exam-v1')).active.questions.length")==20
 openpage('/exam/java/');assert page.evaluate("JSON.parse(localStorage.getItem('masar-advanced-exam-v1')).active.questions.length")==20
 openpage('/exam/');page.get_by_role('button',name='استئناف',exact=True).click();assert page.locator('.ae-clock').is_visible()
 page.get_by_role('button',name='إنهاء الامتحان').click();page.get_by_role('button',name='تأكيد التسليم').click();assert page.locator('.ae-score').count()>0;assert page.locator('.ae-result-stats > div').count()==6
 openpage('/exam/?tab=results');assert page.locator('.ae-history').count()==1
 openpage('/exam/?lang=en');assert page.locator('.ec-tabs').get_by_text('Question bank').count()==1
 openpage('/');assert page.locator('.dashboard-practice a[href="/exam/"]').count()==1;assert page.locator('.dashboard-practice a[href="/review/"]').count()==0
 openpage('/courses/java/');assert page.locator('.course-applications a[href="/exam/"]').count()==1
 assert not errors,errors
 print('Isolated Chromium checks passed: five tabs, nav, legacy selection, unified bank count/filter/grading, error records, traps, legacy score and practice, active exam resume, language, home/course entry.');b.close()
