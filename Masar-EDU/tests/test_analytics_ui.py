"""Isolated Chromium with mocked local storage; uses actual generated HTML/scripts."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json,mimetypes
root=Path(__file__).resolve().parents[1]/'dist'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':950},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 import re
 store={}
 def goto(path):
  global store,page
  try:store=page.evaluate('window.__testStore') or store
  except:pass
  page.close();page=b.new_page(viewport={'width':1440,'height':950},accept_downloads=True);page.on('pageerror',lambda e:errors.append(str(e)))
  path,_,query=path.partition('?');html=(root/path.lstrip('/')/'index.html').read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);styles=re.findall(r'<link rel="stylesheet" href="/([^"]+)">',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html)
  page.set_content(html);page.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});}',store)
  for name in styles:page.add_style_tag(content=(root/name).read_text())
  for name in scripts:
   code=(root/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?'+query if query else '')).replace('location.reload();','void 0;')
   page.add_script_tag(content=code)
  page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
 goto('/progress/');assert page.locator('#analytics-root h1').inner_text()=='تحليل الأداء الأكاديمي';assert page.locator('.an-stat .an-number').first.inner_text()=='0';assert page.locator('.an-stat .an-number').nth(1).inner_text()=='—'
 # Record a correct answer even though the existing mistakes store intentionally does not store first correct answers.
 page.evaluate("MasarReview.record('bank:1-3',true,'quick','JVM');MasarReview.record('bank:1-4',false,'bank','wrong');")
 goto('/progress/');assert page.locator('.an-stat .an-number').first.inner_text()=='2';assert page.locator('.an-stat .an-number').nth(1).inner_text()=='50%'
 page.get_by_role('button',name='الفصول والمفاهيم').click();assert page.locator('.an-concept').count()==26;assert page.locator('.an-concept').filter(has_text='المترجم وJVM').inner_text().find('50%')>=0
 page.get_by_role('button',name='الأداء البرمجي',exact=True).click();assert page.locator('.an-stat .an-number').first.inner_text()=='0';page.get_by_role('button',name='الجاهزية',exact=True).click();assert 'الأدلة غير مكتملة' in page.locator('.an-body').inner_text()
 page.get_by_role('button',name='التوصيات والتقارير').click()
 assert page.locator('a[href="/exam/java/?analyticsConcept=compiler"]').count()==1
 assert page.locator('a[href="/exam/java/coding/?analyticsConcept=compiler"]').count()==0
 assert page.locator('.an-recommend').filter(has_text='المترجم وJVM').locator('a[href="/labs/1/"]').count()==1
 page.evaluate('window.print=()=>{window.__printed=!!document.querySelector(".an-print")}');page.get_by_role('button',name='PDF / Print',exact=True).click();assert page.evaluate('window.__printed');assert page.locator('.an-report-table').count()==5;assert page.locator('.an-print').get_attribute('dir')=='rtl';page.pdf(path=os.environ['MASAR_TEST_PDF'],format='A4',print_background=True,prefer_css_page_size=True) if os.environ.get('MASAR_TEST_PDF') else None;page.evaluate('window.dispatchEvent(new Event("afterprint"))')
 with page.expect_download() as dl:page.get_by_role('button',name='CSV',exact=True).click()
 assert dl.value.suggested_filename=='masar-performance.csv';assert 'chapterStats' in Path(dl.value.path()).read_text(encoding='utf-8-sig');assert 'مقدمة في البرمجة' in Path(dl.value.path()).read_text(encoding='utf-8-sig')
 with page.expect_download() as dl:page.get_by_role('button',name='JSON',exact=True).click()
 assert json.loads(Path(dl.value.path()).read_text())['summary']['unique']==2
 with page.expect_download() as dl:page.get_by_role('button',name='تحميل نسخة احتياطية').click()
 backup=Path(dl.value.path()).read_bytes();assert 'masar-analytics-events-v1' in json.loads(backup)['data']
 page.evaluate("localStorage.removeItem('masar-analytics-events-v1');localStorage.setItem('masar-notebook-v1','KEEP');")
 page.once('dialog',lambda d:d.accept());page.locator('input[type=file]').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':backup});page.wait_for_function("JSON.parse(localStorage.getItem('masar-analytics-events-v1')||'[]').length===2");assert page.evaluate("localStorage.getItem('masar-notebook-v1')")=='KEEP'
 # A recommendation must reset all stale filters (including the old selected question).
 stale={'chapter':'7','level':'5','type':'output','search':'unmatched previous search','id':'a45'}
 page.evaluate("s=>localStorage.setItem('masar-unified-bank-v1',JSON.stringify(s))",stale)
 goto('/exam/java/?analyticsConcept=compiler');assert 'المفهوم المحدد' in page.locator('#advanced-exam').inner_text();assert page.locator('a[href="/exam/java/"]').count()>0
 for label in ['الفصل','الصعوبة','نوع السؤال']:assert page.get_by_label(label,exact=True).input_value()=='all'
 assert page.locator('#advanced-exam input[type=search]').input_value()==''
 expected=page.evaluate("masarAdvancedQuestions.filter(q=>(MasarAnalyticsMeta.tags[q.reviewId||'advanced:'+q.id]||[]).includes('compiler')).length")
 assert expected>0 and page.locator('.ae-bank-pager .ae-ltr').inner_text()==f'1 / {expected}'
 # Manual filters remain available within the concept, and ordinary bank visits retain them.
 page.get_by_label('الصعوبة',exact=True).select_option('5');assert 'لا توجد أسئلة بهذه الفلاتر' in page.locator('#advanced-exam').inner_text()
 goto('/exam/java/');assert page.get_by_label('الصعوبة',exact=True).input_value()=='5'
 goto('/exam/java/?analyticsConcept=invalid-concept');assert page.get_by_label('الصعوبة',exact=True).input_value()=='5'
 goto('/exam/java/?analyticsChapter=3');assert page.get_by_label('الفصل',exact=True).input_value()=='3';assert page.get_by_label('الصعوبة',exact=True).input_value()=='all'
 goto('/exam/java/?analyticsConcept=compiler&analyticsChapter=3');assert page.get_by_label('الفصل',exact=True).input_value()=='all';assert page.locator('.ae-bank-pager .ae-ltr').inner_text()==f'1 / {expected}'
 goto('/exam/java/coding/?analyticsConcept=division');expected_titles=page.evaluate("masarCodingQuestions.filter(q=>(MasarAnalyticsMeta.tags[q.reviewId||q.id]||[]).includes('division')).map(q=>q.title)");assert len(expected_titles)>=2;assert page.locator('.ae-mode').count()==min(12,len(expected_titles));assert page.locator('.ae-mode h2').all_text_contents()==expected_titles[:12];assert 'Minutes and seconds' in page.locator('#advanced-exam').inner_text()
 goto('/');assert '50%' in page.locator('#analytics-summary').inner_text();assert page.locator('a[href="/progress/"]').count()>0
 goto('/progress/?lang=en');assert 'Student Analytics' in page.locator('#analytics-root h1').inner_text();assert not errors,errors
 b.close();print('Chromium: simulated storage, empty state, event hook, concept heatmap, readiness, CSV/JSON export, backup restore, dashboard, English passed.')
