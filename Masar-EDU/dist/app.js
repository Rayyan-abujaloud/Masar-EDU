'use strict';
const storageKey = 'java-campus-v1';
const chapterCount = 7;
const chapterPaths = Array.from({length:chapterCount}, (_, i) => '/chapters/' + (i + 1) + '/');
const learningPath = /^\/(?:chapters\/[1-7]|labs\/[1-8]|exam\/java(?:\/practice)?)\/$/;

function loadDeviceProgress() {
  try {
    const stored = localStorage.getItem(storageKey);
    const data = JSON.parse(stored || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const done = Array.isArray(data.done) ? [...new Set(data.done.filter(n => Number.isInteger(n) && n >= 1 && n <= chapterCount))] : [];
      const score = Number.isInteger(data.score) && data.score >= 0 && data.score <= 12 ? data.score : null;
      const recent = Number.isInteger(data.recent) && data.recent >= 1 && data.recent <= chapterCount ? data.recent : null;
      const lastPath = data.last?.path === '/exam/' ? '/exam/java/practice/' : data.last?.path;
      const last = learningPath.test(lastPath || '')
        ? {path:lastPath, y:Number.isFinite(data.last.y) ? Math.max(0, Math.min(data.last.y, 1000000)) : 0}
        : (recent ? {path:chapterPaths[recent-1],y:0} : null);
      return {done,score,last,started:data.started === true || !!last || !!done.length || score !== null};
    }
  } catch { /* Start with defaults if browser storage cannot be read. */ }
  return {done:[],score:null,last:null,started:false};
}

const progressScope = window.MasarProgress;
function loadProgress() { return progressScope ? progressScope.read() : loadDeviceProgress(); }
function readPassedLabs() {
  if (progressScope) return progressScope.read().passed;
  const passed=[];
  try { for(let n=1;n<=8;n++) if(localStorage.getItem('masar-java-lab-'+n)==='passed')passed.push(n); } catch {}
  return passed;
}
let state = loadProgress();
if(progressScope&&!document.getElementById('student-account')) {
  const container=document.querySelector('.dashboard-overview')||document.querySelector('#main');
  if(container) {
    const scopeNotice=document.createElement('p');scopeNotice.dataset.progressScope='';scopeNotice.className='learning-scope-note';
    scopeNotice.setAttribute('role','status');
    const feedback=document.createElement('p');feedback.dataset.progressFeedback='';feedback.className='learning-scope-feedback';feedback.setAttribute('role','status');
    if(container.matches('.dashboard-overview'))container.append(scopeNotice,feedback);
    else container.append(scopeNotice,feedback);
  }
}
function guestChange(change) {
  let stored;
  try { stored = localStorage.getItem(storageKey); } catch {}
  if (stored) state = loadDeviceProgress();
  change(state);
  try { localStorage.setItem(storageKey,JSON.stringify(state)); } catch {}
}
function progressStatus() { return progressScope?.status().mode || 'device'; }
function refreshScopeNotice() {
  const notice=document.querySelector('[data-progress-scope]');
  if(!notice)return;
  const v=progressScope?.status();
  const label = v?.mode==='checking' ? ui('جارٍ التحقق من نطاق التقدّم…','Checking progress scope…') :
    v?.mode==='blocked' ? ui('تقدّم الحساب غير متاح. لا تُحفظ تغييرات في النطاق المشترك.','Account progress unavailable. Changes will not be saved to shared storage.') :
    v?.mode==='account' ? ui('تقدّم حسابك: الفصول والمختبرات فقط.','Account progress: chapters and labs only.') +
      (v.paused?ui(' المزامنة متوقفة مؤقتًا.',' Sync paused.'):v.pendingCount?ui(' تغييرات محلية بانتظار المزامنة.',' Local changes pending sync.'):v.status==='synced'?ui(' تمت المزامنة.',' Synchronized.'):ui(' نسخة محلية؛ تحقق من حالة المزامنة في حسابي.',' Local account copy; check sync status in Account.')) :
    ui('تقدّم هذا المتصفح، مشترك بين الحسابات.','Device-local progress, shared across accounts.');
  notice.textContent=label;
}

function lessonName(path) {
  if (!path) return ui('أساسيات البرمجة بلغة Java');
  const item = (window.courseCatalog || []).find(item => item.url === path);
  if (path === '/exam/java/practice/') return ui('اختبار Java التدريبي');
  if (path === '/exam/java/') return ui('بنك أسئلة Java');
  const match = path.match(/^\/(chapters|labs)\/(\d+)\//);
  if (item && match) {
    if (masarLanguage === 'en') return match[1] === 'chapters' ? 'Chapter ' + match[2] + ' — ' + ui(item.title, item.en) : item.en;
    return (match[1] === 'chapters' ? 'الفصل ' : 'المختبر ') + match[2] + ' — ' + item.title;
  }
  return item ? ui(item.title, item.en) : ui('أساسيات البرمجة بلغة Java');
}

function resumeTarget() {
  const lastPath = state.last?.path;
  const chapter = chapterPaths.indexOf(lastPath) + 1;
  if (lastPath && (!chapter || !state.done.includes(chapter))) {
    return {path:lastPath+'?resume=1',next:false};
  }
  const nextChapter = chapterPaths.find((_,i) => i + 1 > chapter && !state.done.includes(i+1))
    || chapterPaths.find((_,i) => !state.done.includes(i+1));
  return {path:nextChapter || '/exam/java/',next:!!lastPath};
}

function displayProgress() {
  const percent = Math.round(state.done.length / chapterCount * 100);
  const unresolved=['checking','blocked'].includes(progressStatus());
  refreshScopeNotice();
  const resume = resumeTarget();
  document.querySelectorAll('[data-enrolled]').forEach(node => {node.textContent = unresolved ? '—' : state.started ? '1' : '0';});
  document.querySelectorAll('[data-lessons]').forEach(node => {node.textContent = unresolved ? '—' : String(state.done.length);});
  const currentChapter = chapterPaths.indexOf(state.last?.path) + 1;
  document.querySelectorAll('[data-chapter-status]').forEach(node => {
    const n = Number(node.dataset.chapterStatus);
    const complete = state.done.includes(n);
    node.textContent = unresolved ? '—' : ui(complete ? 'مكتمل' : n === currentChapter ? 'قيد الدراسة' : 'لم يبدأ');
    node.classList.toggle('complete',complete);
    node.classList.toggle('is-current',!complete && n === currentChapter);
  });
  document.querySelectorAll('[data-percent]').forEach(node => {node.textContent = unresolved ? '—' : percent + '%';});
  document.querySelectorAll('[data-meter]').forEach(meter => {
    meter.setAttribute('aria-valuenow',percent);
    meter.querySelector('i').style.width = percent + '%';
  });
  document.querySelectorAll('[data-completion]').forEach(node => {
    const chapter = Number(node.dataset.completion);
    const done = state.done.includes(chapter);
    node.textContent = done ? '✓' : String(chapter).padStart(2,'0');
    node.classList.toggle('done',done);
    if (done) node.setAttribute('aria-label',ui('مكتمل'));
    else node.removeAttribute('aria-label');
  });
  document.querySelectorAll('[data-completion-tag]').forEach(node => {
    node.classList.toggle('done',state.done.includes(Number(node.dataset.completionTag)));
  });
  document.querySelectorAll('[data-resume]').forEach(link => {
    link.href = link.dataset.resume === 'dashboard' && !state.started ? '/courses/java/' : resume.path;
    link.textContent = ui(!state.started
      ? (link.dataset.resume === 'course' ? 'التسجيل وبدء التعلّم' : 'بلّش من هون')
      : resume.path === '/exam/java/' ? 'فتح بنك الأسئلة' : resume.next ? 'متابعة إلى الفصل التالي' : 'كمّل طريقك');
  });
  document.querySelectorAll('[data-last-lesson]').forEach(node => {
    node.textContent = lessonName(resume.next ? resume.path.split('?')[0] : state.last?.path);
  });
  document.querySelectorAll('[data-last-course]').forEach(node => {
    node.textContent = ui(state.started ? 'آخر مادة درستها · Java' : 'مادتك الأولى');
  });
  document.querySelectorAll('[data-last-detail]').forEach(node => {
    node.textContent = resume.next ? ui('متابعة التعلّم من الفصل التالي','Continue with the next chapter') : ui(state.last ? 'آخر موضع دراسي' : state.started ? 'ابدأ الفصل الأول من مادة Java' : 'لا تترك حالك للآخر... بلّش خطوة اليوم.');
  });
  document.querySelectorAll('[data-current-course]').forEach(node => {node.hidden = !state.started;});
  document.querySelectorAll('[data-empty-courses]').forEach(node => {node.hidden = state.started;});
  document.querySelectorAll('[data-last-score]').forEach(node => {
    node.textContent = state.score === null ? ui('لم تُقدّم الاختبار الشامل بعد.')
      : ui('نتيجة آخر محاولة مكتملة: '+state.score+' من 12.', 'Last completed exam: '+state.score+' of 12.');
  });
  const labs=readPassedLabs();
  document.querySelectorAll('[data-lab-tag]').forEach(node=>{
    const done=labs.includes(Number(node.dataset.labTag));
    node.classList.toggle('done',done);
    node.setAttribute('aria-label',unresolved?ui('قيد التحقق','Checking'):done?ui('مختبر مجتاز','Lab passed'):ui('مختبر غير مجتاز','Lab not passed'));
    node.textContent='LAB '+String(node.dataset.labTag).padStart(2,'0')+(done?' ✓':'');
  });
  const labProgress = document.querySelector('[data-lab-progress]');
  if (labProgress) {
    const passed=readPassedLabs().length;
    labProgress.textContent = unresolved ? '—' : passed ? ui('المختبرات المجتازة: '+passed+' من 8.', 'Labs passed: '+passed+' of 8.') : ui('لم تُنجز أي مختبر بعد.');
  }
}

const activePath = location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
if (learningPath.test(activePath)) {
  let positionTimer, pendingPosition=null;
  function savePosition() {
    clearTimeout(positionTimer);
    const value=pendingPosition;pendingPosition=null;
    if(!value)return;
    if(progressScope) {
      if(progressScope.owns(value.key))void progressScope.writeLocal({last:{path:activePath,y:value.y},started:true},value.key);
    } else guestChange(data=>{if(data.last?.path===activePath)data.last.y=value.y;});
  }
  function enter() {
    const key=progressScope?.capture();
    if(progressScope&&!key)return;
    state=loadProgress();
    const restoring=new URLSearchParams(location.search).get('resume')==='1'&&state.last?.path===activePath;
    const y=restoring?state.last.y:0;
    if(progressScope)void progressScope.writeLocal({last:{path:activePath,y},started:true},key);
    else guestChange(data=>{data.last={path:activePath,y};data.started=true;});
    if(y) {
      const restore=()=>{if(!progressScope||progressScope.owns(key))window.scrollTo({top:y,behavior:'instant'});};
      if(document.readyState==='complete')restore();else window.addEventListener('load',restore,{once:true});
    }
  }
  if(progressScope)void progressScope.ready().then(enter);else enter();
  window.addEventListener('scroll',()=>{
    const key=progressScope?.capture();
    if(progressScope&&!key)return;
    pendingPosition={key,y:Math.max(0,Math.min(1000000,Math.round(window.scrollY)))};
    clearTimeout(positionTimer);positionTimer=setTimeout(savePosition,180);
  },{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)savePosition();});
  window.addEventListener('pagehide',savePosition,{capture:true});
}
const mark = document.querySelector('[data-mark]');
let marking=false;
function refreshMark() {
  if(!mark)return;
  const completed=state.done.includes(Number(mark.dataset.mark));
  mark.disabled=marking||['checking','blocked'].includes(progressStatus());
  mark.setAttribute('aria-pressed',String(completed));
  mark.textContent=ui(completed?'✓ الفصل مكتمل':'تحديد الفصل كمكتمل');
}
function refreshProgress() {
  state=loadProgress();refreshMark();displayProgress();
  const n=chapterPaths.indexOf(state.last?.path)+1;
  const suggested=n&&!state.done.includes(n)?n:chapterPaths.findIndex(path=>path===resumeTarget().path)+1||
    chapterPaths.findIndex((_,i)=>!state.done.includes(i+1))+1;
  if(suggested) {
    const unit=document.querySelector('.unit-list [data-chapter-status="'+suggested+'"]')?.closest('details');
    if(unit&&!unit.dataset.progressOpened){unit.open=true;unit.dataset.progressOpened='1';}
  }
}
if(mark) {
  mark.addEventListener('click',async()=>{
    if(marking)return;
    const n=Number(mark.dataset.mark),completed=!state.done.includes(n);
    marking=true;refreshMark();
    try {
      if(progressScope)await progressScope.setChapter(n,completed,progressScope.capture());
      else guestChange(data=>{data.done=completed?[...new Set([...data.done,n])]:data.done.filter(x=>x!==n);});
    } finally {marking=false;refreshProgress();}
  });
}
window.addEventListener('masar-progress-change',refreshProgress);
window.addEventListener('storage',event=>{
  if(!progressScope&&(event.key===storageKey||event.key===null||event.key?.startsWith('masar-java-lab-')))refreshProgress();
});
window.addEventListener('pageshow',event=>{if(event.persisted)refreshProgress();});
refreshProgress();
const sidebarToggle=document.querySelector('[data-sidebar-toggle]');
if(sidebarToggle){
  const key='masar-sidebar-compact-v2', mobile=window.matchMedia('(max-width:720px)');
  let compact=false; try{compact=localStorage.getItem(key)==='1';}catch{}
  function applySidebar(){
    document.body.classList.toggle('sidebar-collapsed',compact&&!mobile.matches);
    sidebarToggle.setAttribute('aria-expanded',String(!compact&&!mobile.matches));
    const label=compact?ui('توسيع القائمة','Expand sidebar'):ui('طي القائمة','Collapse sidebar');
    sidebarToggle.setAttribute('aria-label',label); sidebarToggle.title=label;
  }
  sidebarToggle.addEventListener('click',()=>{compact=!compact;try{localStorage.setItem(key,compact?'1':'0');}catch{}applySidebar();});
  mobile.addEventListener('change',applySidebar); applySidebar();
}
const search=document.querySelector('#search-dialog');
const input=document.querySelector('#search-input');
const searchResults=document.querySelector('#search-results');
function updateSearch() {
  const raw = input.value.trim().toLocaleLowerCase();
  const words=raw.split(/\s+/).filter(Boolean);
  searchResults.replaceChildren();
  const shortcuts=[{title:'الرئيسية',en:'Home',url:'/',prefix:'Masar EDU'},{title:'المواد الدراسية',en:'Courses',url:'/courses/',prefix:'Masar EDU'},{title:'المختبرات',en:'Labs',url:'/labs/',prefix:'Java'}];
  const matches=[...shortcuts,...(window.courseCatalog||[])].filter(item=>{
    const text=[item.title,item.en,item.prefix].join(' ').toLocaleLowerCase();
    return words.every(word=>text.includes(word));
  });
  for(const item of matches){
    const link=document.createElement('a');
    link.href=item.url;
    link.textContent=ui(item.prefix+' · '+item.title,item.en);
    searchResults.append(link);
  }
  if(!matches.length) searchResults.textContent=ui('لا توجد نتائج مطابقة.');
}
function openSearch(){
  if(!search.open){
    search.showModal();
    updateSearch();
    input.focus();
  }
}
for (const button of document.querySelectorAll('[data-search]')) button.addEventListener('click',openSearch);

const sizeKey = 'masar-text-size-v1';
const sizeSetting = document.querySelector('[data-text-size-setting]');
function applyTextSize() {
  let large = false;
  try { large = localStorage.getItem(sizeKey) === 'large'; } catch { /* Use the default setting. */ }
  document.body.dataset.textSize = large ? 'large' : 'normal';
  if (sizeSetting) sizeSetting.value = document.body.dataset.textSize;
}
applyTextSize();
if (sizeSetting) sizeSetting.addEventListener('change', () => {
  const size = sizeSetting.value === 'large' ? 'large' : 'normal';
  document.body.dataset.textSize = size;
  const status = document.querySelector('[data-settings-status]');
  status.hidden = false;
  try {
    localStorage.setItem(sizeKey,size);
    status.textContent = ui('تم حفظ تفضيل حجم النص.','Text size preference saved.');
  } catch { status.textContent = ui('تم تغيير حجم النص في هذه الصفحة.','Text size changed for this page.'); }
});
window.addEventListener('storage', event => { if (event.key === sizeKey || event.key === null) applyTextSize(); });
input.addEventListener('input',updateSearch);
search.addEventListener('keydown',event=>{
  const links=[...searchResults.querySelectorAll('a')]; if(!links.length)return;
  const index=links.indexOf(document.activeElement);
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault(); const step=event.key==='ArrowDown'?1:-1;
    links[index===-1?(step===1?0:links.length-1):(index+step+links.length)%links.length].focus();
  } else if(event.key==='Enter'&&document.activeElement===input){event.preventDefault();links[0].click();}
});
document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
    event.preventDefault();
    openSearch();
  }
});
const quiz=document.querySelector('[data-quiz]');
if(quiz){
  const fields=[...quiz.querySelectorAll('[data-question]')];
  const score=quiz.querySelector('[data-score]');
  const recorded=new WeakMap();
  quiz.querySelectorAll('[data-question] details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)d.closest('[data-question]').dataset.hintUsed='1';}));
  quiz.addEventListener('change',event=>{const field=event.target.closest('[data-question]');if(field)recorded.delete(field);});
  quiz.addEventListener('submit',event=>{
    event.preventDefault();
    let total=0,answered=0;
    fields.forEach(field=>{
      const choice=field.querySelector('input:checked');
      const correct=choice?.value===field.dataset.correct;
      const box=field.querySelector('[data-feedback]');
      box.hidden=false;
      if(choice){answered++;if(!recorded.has(field)){window.MasarReview?.record(field.dataset.reviewId,correct,'practice',choice.closest('label')?.querySelector('span')?.textContent||'',Date.now(),{earned:Number(correct),max:1,assisted:field.dataset.hintUsed==='1'});recorded.set(field,true);}}
      if(correct) total++;
      box.className='feedback'+(correct?'':' wrong');
      box.textContent=choice?ui(correct?'إجابة صحيحة.':'راجع الإجابة.')+' '+box.dataset.explanation:ui('اختر إجابة ليظهر التصحيح.');
    });
    score.hidden=false;
    score.textContent=ui('النتيجة '+total+' من '+fields.length+'. أجبت عن '+answered+' من '+fields.length+'.',
      'Score: '+total+' of '+fields.length+'. Answered '+answered+' of '+fields.length+'.');
    if(answered===fields.length) {
      if(progressScope)void progressScope.writeLocal({score:total,started:true},progressScope.capture());
      else guestChange(data=>{data.score=total;});
    }
    score.focus();
  });
  quiz.addEventListener('reset',()=>{
    fields.forEach(field=>{recorded.delete(field);delete field.dataset.hintUsed;});
    for(const node of quiz.querySelectorAll('[data-feedback], [data-score]')){node.hidden=true;node.textContent='';}
  });
}
