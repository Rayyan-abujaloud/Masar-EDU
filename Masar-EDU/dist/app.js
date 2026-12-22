'use strict';
const storageKey = 'java-campus-v1';
const chapterCount = 7;
const chapterPaths = Array.from({length:chapterCount}, (_, i) => '/chapters/' + (i + 1) + '/');
const learningPath = /^\/(?:chapters\/[1-7]|labs\/[1-8]|exam\/java(?:\/practice)?)\/$/;

function loadProgress() {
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

let state = loadProgress();
function updateProgress(change) {
  let stored;
  try { stored = localStorage.getItem(storageKey); } catch { /* Retain in-memory progress. */ }
  if (stored) state = loadProgress();
  change(state);
  try { localStorage.setItem(storageKey,JSON.stringify(state)); } catch { /* Browser storage is optional. */ }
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
  const resume = resumeTarget();
  document.querySelectorAll('[data-enrolled]').forEach(node => {node.textContent = state.started ? '1' : '0';});
  document.querySelectorAll('[data-lessons]').forEach(node => {node.textContent = String(state.done.length);});
  const currentChapter = chapterPaths.indexOf(state.last?.path) + 1;
  document.querySelectorAll('[data-chapter-status]').forEach(node => {
    const n = Number(node.dataset.chapterStatus);
    const complete = state.done.includes(n);
    node.textContent = ui(complete ? 'مكتمل' : n === currentChapter ? 'قيد الدراسة' : 'لم يبدأ');
    node.classList.toggle('complete',complete);
    node.classList.toggle('is-current',!complete && n === currentChapter);
  });
  document.querySelectorAll('[data-percent]').forEach(node => {node.textContent = percent + '%';});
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
  const labProgress = document.querySelector('[data-lab-progress]');
  if (labProgress) {
    let passed = 0;
    try {
      for (let n = 1; n <= 8; n++) {
        if (localStorage.getItem('masar-java-lab-' + n) === 'passed') passed++;
      }
    } catch { /* Saved progress is optional when storage is disabled. */ }
    labProgress.textContent = passed ? ui('المختبرات المجتازة: '+passed+' من 8.', 'Labs passed: '+passed+' of 8.') : ui('لم تُنجز أي مختبر بعد.');
  }
}

const activePath = location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
if (learningPath.test(activePath)) {
  const restoring = new URLSearchParams(location.search).get('resume') === '1' && state.last?.path === activePath;
  const initialY = restoring ? state.last.y : 0;
  updateProgress(data => {data.last = {path:activePath,y:initialY};data.started = true;});
  if (initialY) {
    window.addEventListener('load', () => window.scrollTo({top:initialY,behavior:'instant'}), {once:true});
  }
  let positionTimer;
  function savePosition() {
    updateProgress(data => {
      if (data.last?.path === activePath) data.last.y = Math.round(window.scrollY);
    });
  }
  window.addEventListener('scroll', () => {
    clearTimeout(positionTimer);
    positionTimer = setTimeout(savePosition,180);
  }, {passive:true});
  window.addEventListener('pagehide',savePosition);
}

const mark = document.querySelector('[data-mark]');
function refreshMark() {
  if (!mark) return;
  const completed = state.done.includes(Number(mark.dataset.mark));
  mark.setAttribute('aria-pressed',String(completed));
  mark.textContent = ui(completed ? '✓ الفصل مكتمل' : 'تحديد الفصل كمكتمل');
}
if (mark) {
  mark.addEventListener('click',() => {
    const n = Number(mark.dataset.mark);
    updateProgress(data => {
      data.done = data.done.includes(n) ? data.done.filter(item => item !== n) : [...data.done,n];
    });
    refreshMark();
    displayProgress();
  });
  refreshMark();
}
window.addEventListener('storage',event => {
  if (event.key === storageKey || event.key === null || event.key?.startsWith('masar-java-lab-')) {
    state = loadProgress();
    refreshMark();
    displayProgress();
  }
});
window.addEventListener('pageshow',event => {
  if (event.persisted) {
    state = loadProgress();
    refreshMark();
    displayProgress();
  }
});
displayProgress();
const lastChapter = chapterPaths.indexOf(state.last?.path) + 1;
const suggestedChapter = lastChapter && !state.done.includes(lastChapter)
  ? lastChapter
  : chapterPaths.findIndex(path => path === resumeTarget().path) + 1
    || chapterPaths.findIndex((_,index) => !state.done.includes(index+1)) + 1;
if (suggestedChapter) {
  const unit = document.querySelector('.unit-list [data-chapter-status="'+suggestedChapter+'"]')?.closest('details');
  if (unit) unit.open = true;
}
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
    if(answered===fields.length) updateProgress(data => {data.score=total;});
    score.focus();
  });
  quiz.addEventListener('reset',()=>{
    fields.forEach(field=>{recorded.delete(field);delete field.dataset.hintUsed;});
    for(const node of quiz.querySelectorAll('[data-feedback], [data-score]')){node.hidden=true;node.textContent='';}
  });
}

// Phase 05.3: account information lives only in the current document.
;(() => {
  const root = document.getElementById('student-account');
  const link = document.querySelector('.side-link[href="/account/"]');
  if (!root && !link) return;
  const en = document.documentElement.lang.startsWith('en') ||
    (typeof masarLanguage !== 'undefined' && masarLanguage === 'en');
  const t = (ar, english) => en ? english : ar;
  const base = '/api/v1/auth/';
  const labels = {
    guest: t('ضيف','Guest'), disabled: t('معطّل','Disabled'),
    authenticated: t('متصل','Signed in'), unavailable: t('غير متاح','Unavailable'),
    checking: t('تحقّق…','Checking…')
  };
  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  const badge = element('span', '', 'student-state');
  link?.append(badge);
  function status(value) {
    if (root) root.dataset.session = value;
    badge.dataset.state = value;
    badge.textContent = labels[value];
    link?.setAttribute('aria-label', t('حسابي','My account') + ' — ' + labels[value]);
  }
  const message = element('p', '', 'student-message');
  message.setAttribute('role','status');
  const panel = element('div', '', 'student-body');
  let callback = null;
  if (root) {
    const url = new URL(location.href);
    callback = url.searchParams.get('auth');
    if (callback !== null) {
      url.searchParams.delete('auth');
      history.replaceState(history.state,'',url);
    }
    root.dir = en ? 'ltr' : 'rtl';
    const article = root.closest('article');
    article.dir = root.dir;
    article.querySelector('h1').textContent = t('حسابي','My account');
    article.classList.add('student-page');
    const local = element('div', '', 'student-local');
    const progress = article.querySelector('a[href="/progress/"]');
    const info = article.querySelector('.lead');
    info.className = 'student-note';
    info.textContent = t('تقدّمك محفوظ في هذا المتصفح ومشترك بين الحسابات التي تستخدمه.',
      'Progress stays in this browser and is shared across accounts that use it.');
    const details = element('div');
    details.append(element('strong', t('تقدّمي الدراسي','Learning progress')), info);
    progress.className = 'student-progress';
    progress.textContent = t('عرض تقدّمي','View progress');
    local.append(details, progress);
    root.replaceChildren(panel, message, local);
  }
  async function request(path, method = 'GET', body = {}) {
    const options = {method, credentials:'same-origin', cache:'no-store',
      redirect:'error', signal:AbortSignal.timeout(12000)};
    if (method !== 'GET') {
      options.headers = {'Content-Type':'application/json','X-Masar-Auth':'1'};
      options.body = JSON.stringify(body);
    }
    const response = await fetch(base + path, options);
    if (!response.ok) throw Object.assign(new Error(), {status:response.status});
    return response.json();
  }
  function problem(error) {
    if (error.status === 429) return t('طلبات كثيرة. حاول بعد قليل.','Too many requests. Try again later.');
    if (error.status === 400) return t('راجع الاسم واللغة.','Check the name and language.');
    if (error.status === 403) return t('رُفض الطلب. افتح المنصة من عنوانها المحلي المعتمد.','Request denied. Use the approved local address.');
    return t('تعذّر إكمال الطلب. حاول مجددًا.','Request unavailable. Please try again.');
  }
  function action(label, fn, primary = false) {
    const button = element('button', label, primary ? 'button' : 'button alt');
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  }
  let busy = false, pending = false, identity = '', draft;
  function lock(value) {
    busy = value;
    root?.setAttribute('aria-busy', String(value));
    panel.querySelectorAll('button,input,select').forEach(n => { n.disabled = value; });
  }
  async function run(task) {
    if (busy) return;
    lock(true);
    message.textContent = '';
    try { await task(); }
    catch (error) { message.textContent = problem(error); }
    finally {
      lock(false);
      if (pending) { pending = false; refresh(); }
    }
  }
  function login() {
    run(async () => {
      const {authorizationUrl} = await request('google/start','POST');
      const url = new URL(authorizationUrl);
      const params = url.searchParams;
      if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url.origin) ||
          url.username || url.password || url.hash || url.protocol !== 'https:' ||
          url.pathname !== '/auth/v1/authorize' ||
          params.getAll('provider').length !== 1 || params.get('provider') !== 'google' ||
          params.getAll('redirect_to').length !== 1 ||
          params.get('redirect_to') !== 'http://127.0.0.1:5500/api/v1/auth/callback') throw new Error();
      location.assign(url.href);
    });
  }
  function anonymous(state, note = '') {
    identity = '';
    draft = null;
    status(state);
    if (!root) return;
    const copy = element('div', '', 'student-copy');
    panel.replaceChildren(copy);
    copy.append(element('h2', state === 'guest' ? t('تصفّح كضيف','Browsing as a guest') :
      state === 'disabled' ? t('تسجيل الدخول معطّل','Sign-in is disabled') : t('تعذّر التحقّق من الجلسة','Session unavailable')));
    copy.append(element('p', state === 'guest' ?
      t('سجّل الدخول لتعديل اسمك ولغة ملفك الشخصي.','Sign in to edit your name and profile language.') :
      state === 'disabled' ?
        t('يمكنك متابعة الدروس والامتحانات كضيف.','You can continue lessons and exams as a guest.') :
        t('يمكنك متابعة الدراسة أثناء انقطاع الاتصال.','You can keep studying while the service is offline.')));
    if (state === 'guest') panel.append(action(t('تسجيل الدخول باستخدام Google','Sign in with Google'), login, true));
    else if (state === 'disabled') {
      const lessons = element('a', t('تصفّح المواد','Browse courses'), 'button');
      lessons.href = '/courses/';
      panel.append(lessons);
    } else panel.append(action(t('إعادة المحاولة','Try again'), () => refresh()));
    message.textContent = note;
  }
  function logout() {
    run(async () => {
      anonymous('checking');
      panel.replaceChildren(element('p', t('جارٍ الخروج…','Signing out…')));
      try {
        const result = await request('logout','POST');
        if (!['guest','disabled'].includes(result.status)) throw new Error();
        if (result.revocation === 'unconfirmed') {
          await check(t('تعذّر تأكيد إنهاء الجلسة لدى المزوّد.','Provider sign-out could not be confirmed.'));
        } else anonymous(result.status, t('تم تسجيل الخروج.','Signed out.'));
      } catch { await check(t('تعذّر تأكيد تسجيل الخروج.','Could not confirm sign-out.')); }
    });
  }
  function validProfile(data, id) {
    const p = data.profile;
    if (!p || p.userId !== id || p.role !== 'student' ||
        typeof p.displayName !== 'string' || !['ar','en'].includes(p.locale)) throw new Error();
    return p;
  }
  function editor(profile) {
    const name = element('input');
    name.type = 'text';
    name.dir = 'auto';
    name.placeholder = t('طالب','Student');
    name.autocomplete = 'nickname';
    name.value = draft?.displayName ?? profile.displayName;
    const locale = element('select');
    locale.add(new Option('العربية','ar'));
    locale.add(new Option('English','en'));
    locale.value = draft?.locale ?? profile.locale;
    const form = element('form');
    for (const [label, field] of [[t('الاسم المعروض','Display name'),name],[t('لغة الملف الشخصي','Profile language'),locale]]) {
      const wrapper = element('label',label);
      wrapper.append(field);
      form.append(wrapper);
    }
    const save = element('button',t('حفظ التغييرات','Save changes'),'button');
    save.type = 'submit';
    form.append(save);
    const values = () => ({displayName:name.value,locale:locale.value});
    form.addEventListener('input', () => { draft = values(); message.textContent = ''; });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if ([...name.value.trim()].length > 80 || /\p{Cc}/u.test(name.value)) {
        message.textContent = t('اكتب اسمًا لا يتجاوز 80 حرفًا دون محارف تحكّم.','Use up to 80 characters without control characters.');
        name.focus();
        return;
      }
      run(async () => {
        const patch = values();
        patch.displayName = patch.displayName.trim();
        try {
          const saved = validProfile(await request('profile','PATCH',patch),identity);
          draft = null;
          name.value = saved.displayName;
          locale.value = saved.locale;
          panel.querySelector('h2').textContent = saved.displayName || t('طالب','Student');
          message.textContent = t('تم حفظ الملف الشخصي.','Profile saved.');
        } catch (error) {
          if (error.status !== 401) throw error;
          await check(t('انتهت الجلسة. لم تُحفظ التغييرات.','Session expired. Changes were not saved.'));
        }
      });
    });
    panel.append(form);
  }
  async function check(note = '') {
    let session;
    const feedback = callback;
    callback = null;
    try {
      session = await request('session');
      if (['guest','disabled'].includes(session.status)) {
        anonymous(session.status, note || (identity ? t('انتهت الجلسة.','Session expired.') :
          feedback ? t('لم يكتمل تسجيل الدخول.','Sign-in did not complete.') : ''));
        return;
      }
      if (session.status !== 'authenticated' || !session.user?.id || !session.user.email) throw new Error();
    } catch (error) { anonymous('unavailable', problem(error)); return; }
    status('authenticated');
    if (!root) return;
    const {id,email} = session.user;
    if (identity !== id) draft = null;
    identity = id;
    message.textContent = note;
    const heading = element('h2',t('طالب','Student'));
    heading.dir = 'auto';
    const address = element('bdi',email);
    address.dir = 'ltr';
    const copy = element('div', '', 'student-copy');
    copy.append(heading, address, element('p', t('نوع الحساب · طالب','Account type · Student')));
    panel.replaceChildren(copy,
      action(t('تسجيل الخروج','Sign out'),logout));
    lock(true);
    try {
      const profile = validProfile(await request('profile'),id);
      heading.textContent = profile.displayName || t('طالب','Student');
      editor(profile);
    } catch (error) {
      if (error.status === 401) {
        anonymous('guest',t('انتهت الجلسة. سجّل الدخول مجددًا.','Session expired. Sign in again.'));
        return;
      }
      panel.append(action(t('إعادة تحميل الملف','Retry profile'), () => refresh()));
      message.textContent = problem(error);
    }
  }
  function refresh() {
    if (busy) { pending = true; return; }
    run(() => check());
  }
  status('checking');
  refresh();
  window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
  if (root) document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
})();
