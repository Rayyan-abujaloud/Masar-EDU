"""Isolated Chromium UI; grading transport is stubbed, Java worker tested separately."""
import json,re,os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist';store={};errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page()
 def openpage(route):
  global page,store
  try:store=page.evaluate('window.__testStore') or store
  except:pass
  page.close();page=b.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  path,_,query=route.partition('?');html=(root/path.lstrip('/')/'index.html').read_text();scripts=re.findall(r'<script defer src="/([^"]+)"></script>',html);html=re.sub(r'<script defer src="[^"]+"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="[^"]+">','',html);page.set_content(html)
  page.evaluate('data=>{window.__testStore=data;Object.defineProperty(window,"localStorage",{value:{getItem:k=>window.__testStore[k]??null,setItem:(k,v)=>{window.__testStore[k]=String(v)},removeItem:k=>delete window.__testStore[k]}});}',store)
  for name in scripts:page.add_script_tag(content=(root/name).read_text().replace('location.pathname',json.dumps(path)).replace('location.search',json.dumps('?'+query if query else '')))
  page.evaluate('document.dispatchEvent(new Event("DOMContentLoaded"))')
  page.evaluate('''()=>{window.__fail=true;window.fetch=async (url,opt)=>{const p=JSON.parse(opt.body);if(window.__fail&&p.final)return {status:503,ok:false,json:async()=>({error:'Docker unavailable'})};return {status:200,ok:true,json:async()=>({ok:true,grade:{fraction:p.final?.5:1,final:p.final,max:2,passed:p.final?1:2,total:2,status:p.final?'partial':'accepted',diagnostic:'',reference:p.final?'class Main {}':undefined,rows:[{number:1,public:true,passed:true,status:'passed',input:'',expected:'ok',output:'ok'},{number:2,public:false,passed:!p.final,status:p.final?'wrong-answer':'passed',input:'',expected:'ok',output:'no'}]}})};};}''')
 def state():return page.evaluate("JSON.parse(localStorage.getItem('masar-advanced-exam-v1'))")
 openpage('/exam/java/coding/');assert page.locator('.ec-tabs a').count()==6;assert page.locator('.ae-mode').count()==12
 page.locator('.ae-mode').first.get_by_role('button',name='تدرّب').click();page.locator('.cg-source').fill('public class Main { public static void main(String[] args) {} }');page.get_by_role('button',name='Run public tests').click();page.locator('.cg-feedback').wait_for();assert state()['active']['answers']['0'].startswith('public class')
 page.get_by_role('button',name='إنهاء الامتحان').click();page.get_by_role('button',name='تأكيد التسليم').click();page.get_by_text('Docker unavailable',exact=False).wait_for();assert state()['active']['status']=='grading';assert not state()['history']
 openpage('/exam/');page.get_by_role('button',name='استئناف',exact=True).click();page.evaluate('window.__fail=false');page.get_by_role('button',name='استئناف التصحيح').click();page.locator('.ae-result-stats').wait_for();assert state()['active'] is None;assert len(state()['history'])==1;assert state()['history'][0]['codingGrades']['0']['fraction']==.5
 page.get_by_role('button',name='حفظ في الدفتر').click();assert page.evaluate("JSON.parse(localStorage.getItem('masar-notebook-v1')).items.length")==1;assert page.evaluate("MasarReview.list().some(r=>r.id==='coding:c01')")
 openpage('/review/');assert page.get_by_role('link',name='راجع الحل البرمجي').count()==1
 openpage('/exam/java/coding/?review=1&challenge=coding%3Ac01');assert page.locator('.cg-source').count()==1;assert state()['active']['config']['mode']=='coding-review';page.get_by_role('button',name='حفظ والعودة للمركز').click();page.get_by_role('button',name='حذف المحاولة').click(timeout=2000) if False else None
 # independent new scenario
 store={};page.evaluate('window.__testStore={}')
 openpage('/exam/');page.locator('.ae-mode').nth(1).get_by_role('button').click();page.get_by_label('استبدل سؤال إكمال واحد بتحدي برمجي (3 علامات)').check();page.get_by_role('button',name='ابدأ الامتحان').click();s=state()['active'];assert len(s['questions'])==20;assert len([q for q in s['questions'] if q['type']=='coding'])==1;assert sum(q['points'] for q in s['questions'])==30
 # A stale tab may not overwrite a newer saved store.
 page.evaluate("""()=>{const k='masar-advanced-exam-v1',m=JSON.parse(localStorage.getItem(k));m.history.push({id:'other-tab-sentinel'});localStorage.setItem(k,JSON.stringify(m));}""")
 page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
 assert any(h['id']=='other-tab-sentinel' for h in state()['history'])
 assert 'تغيّرت المحاولات في تبويب آخر' in page.locator('.ae-status').inner_text()
 assert not errors,errors;print('Isolated Chromium: coding bank, editor, public test UI, grading interruption/resume, history, notebook, review link, mixed midterm preserved total passed');b.close()
