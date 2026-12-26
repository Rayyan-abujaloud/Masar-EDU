'use strict';
const workspace=document.querySelector('[data-java-lab]');
if(workspace){
  const code=workspace.querySelector('#java-source');
  const input=workspace.querySelector('#java-input');
  const terminal=workspace.querySelector('#java-output');
  const terminalStatus=workspace.querySelector('[data-terminal-status]');
  const report=workspace.querySelector('#java-report');
  const solution=document.querySelector('#java-solution');
  const solutionButton=workspace.querySelector('[data-solution]');
  const testCases=JSON.parse(document.querySelector('#lab-cases').textContent);
  let worker=null,timer=null;
  let solutionViewed=false;
  solutionButton?.addEventListener("click",()=>{solutionViewed=true;});
  solution?.addEventListener("toggle",()=>{if(solution.open)solutionViewed=true;});
  const draftKey = 'masar-java-draft-' + workspace.dataset.javaLab;
  let draftTimer, dirtyDraft = false;
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
    if (typeof draft?.code === 'string') code.value = draft.code.slice(0,code.maxLength);
    if (typeof draft?.input === 'string') input.value = draft.input.slice(0,input.maxLength);
  } catch { /* The default exercise remains available when storage is disabled. */ }
  function saveDraft() {
    if (!dirtyDraft) return;
    try {
      localStorage.setItem(draftKey,JSON.stringify({code:code.value,input:input.value}));
      dirtyDraft = false;
    } catch { /* Editing and running code still work without browser storage. */ }
  }
  for (const field of [code,input]) {
    field.addEventListener('input',() => {
      dirtyDraft = true;
      clearTimeout(draftTimer);
      draftTimer = setTimeout(saveDraft,180);
    });
  }
  window.addEventListener('pagehide',saveDraft);

  function output(text,error=false) {
    terminal.textContent=text;
    terminal.classList.toggle('run-error',error);
  }
  function gradeReport(cases) {
    const good=cases.filter(item=>item.pass).length;
    const headline=document.createElement('strong');
    headline.textContent=good===cases.length
      ? ui('كل حالات الاختبار نجحت ('+good+'/'+cases.length+').','All test cases passed ('+good+'/'+cases.length+').')
      : ui('نجحت '+good+' من '+cases.length+' حالات.',good+' of '+cases.length+' test cases passed.');
    report.replaceChildren(headline);
    report.hidden=false;
    report.classList.toggle('all-pass',good===cases.length);
    for(const [index,item] of cases.entries()){
      const detail=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent=ui((item.pass?'نجحت':'تحتاج إلى مراجعة')+' · الحالة '+(index+1),
        (item.pass?'Passed':'Needs review')+' · Case '+(index+1));
      detail.append(summary);
      detail.open=!item.pass&&cases.findIndex(candidate=>!candidate.pass)===index;
      const entries=[[ui('المدخل','Input'),item.input],[ui('الناتج المتوقع','Expected output'),item.expected],[ui('مخرجات برنامجك','Your output'),item.error||item.actual]];
      for(const [label,text] of entries){
        const name=document.createElement('p');
        name.textContent=label;
        const result=document.createElement('pre');
        result.dir='ltr';
        result.textContent=text||'—';
        detail.append(name,result);
      }
      report.append(detail);
    }
    return good===cases.length;
  }
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker=null;
    workspace.querySelectorAll('[data-execute]').forEach(button=>{button.disabled=false;});
    workspace.removeAttribute('aria-busy');
  }
  function start(mode) {
    if(worker) return;
    terminalStatus.textContent='';
    report.hidden=true;
    workspace.setAttribute('aria-busy','true');
    workspace.querySelectorAll('[data-execute]').forEach(button=>{button.disabled=true;});
    output(mode==='grade'
      ? ui('جارٍ اختبار الشيفرة وفق الحالات المحدّدة…','Checking your code against the test cases…')
      : ui('جارٍ تشغيل الشيفرة…','Running your code…'));
    try { worker=new Worker('/java-worker.js'); }
    catch { stop();output('تعذّر فتح محرّر التنفيذ في هذا المتصفح.',true);return; }
    const activeWorker=worker;
    const progress = window.MasarProgress, scope = progress?.capture();
    activeWorker.onmessage=({data})=>{
      if(worker!==activeWorker) return;
      stop();
      if(data.kind==='error') output(data.message,true);
      else if(data.kind==='run') output(data.output||'اكتمل التنفيذ. لم يُنتج البرنامج أي مخرجات.');
      else {
        const first=data.cases[0];
        const passed=gradeReport(data.cases);
        if(data.cases.length)window.MasarAnalyticsEvents?.record("lab:"+workspace.dataset.javaLab,"lab",data.cases.filter(x=>x.pass).length,data.cases.length,Date.now(),{assisted:solutionViewed?true:null});
        output(first.error||first.actual||'لم يُنتج البرنامج أي مخرجات.',!first.pass);
        if(passed){
          if(progress) {
            void progress.passLab(Number(workspace.dataset.javaLab),scope).then(saved=>{
              if(!saved)terminalStatus.textContent=ui('نجح الحل لكن لم يُحفظ اجتياز المختبر.','Code passed, but lab progress was not saved.');
              else if(progress.owns(scope))terminalStatus.textContent=ui('تم حفظ اجتياز المختبر.','Lab completion saved locally.');
            });
          } else {
            try { localStorage.setItem('masar-java-lab-'+workspace.dataset.javaLab,'passed'); } catch {}
          }
        }
      }
    };
    activeWorker.onerror=event=>{
      event.preventDefault();
      if(worker!==activeWorker) return;
      stop();
      output('حدث خطأ عند تشغيل المحرّر. أعد تحميل الصفحة وحاول مجددًا.',true);
    };
    timer=setTimeout(()=>{
      if(worker!==activeWorker) return;
      stop();
      output('انتهت مهلة التنفيذ. راجع شرط التوقّف في الشيفرة.',true);
    },2500);
    activeWorker.postMessage({mode,source:code.value,input:input.value,tests:testCases,requiredMethod:workspace.dataset.requiredMethod});
  }
  workspace.querySelector('[data-clear-terminal]').addEventListener('click',()=>{
    stop();
    output('');
    report.hidden=true;
    report.replaceChildren();
    report.classList.remove('all-pass');
    terminalStatus.textContent=ui('تم مسح التيرمنل.','Terminal cleared.');
  });
  workspace.querySelectorAll('[data-execute]').forEach(button=>button.addEventListener('click',()=>start(button.dataset.execute)));
  code.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();start('run');}
  });
  solutionButton.addEventListener('click',()=>{
    solution.open=!solution.open;
    if(solution.open) solution.scrollIntoView({block:'nearest'});
  });
  solution.addEventListener('toggle',()=>solutionButton.setAttribute('aria-expanded',String(solution.open)));
}

