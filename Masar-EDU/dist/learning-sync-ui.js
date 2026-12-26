'use strict';
(() => {
  const progress=window.MasarProgress;
  const root=document.querySelector('#student-account');
  if(!root||!progress)return;
  const t=(ar,en)=>typeof masarLanguage!=='undefined'&&masarLanguage==='en'?en:ar;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const card=el('section','','student-card student-learning-sync');
  card.id='student-learning-sync';
  card.setAttribute('aria-labelledby','student-sync-title');
  const title=el('h2',t('مزامنة التقدّم','Learning synchronization'));title.id='student-sync-title';
  const body=el('div','','student-sync-body');
  const feedback=el('p','','student-sync-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-atomic','true');
  card.append(title,body,feedback);
  root.append(card);
  let working=false,preview=null,selection=new Set(),scopeToken=null,feedbackText='';
  const statusLabels={
    checking:t('جارٍ التحقق…','Checking…'),unverified:t('الجلسة غير مؤكدة','Session unverified'),
    guest:t('تقدّم الزائر على الجهاز','Guest device progress'),disabled:t('المصادقة معطّلة','Authentication disabled'),
    'device-only':t('المزامنة غير مفعّلة','Sync not enabled'),
    cached:t('نسخة حساب محلية، بانتظار التحقق','Cached account progress; verification pending'),
    pending:t('تغييرات محلية بانتظار المزامنة','Local changes pending sync'),paused:t('المزامنة متوقفة مؤقتًا','Sync paused'),
    syncing:t('جارٍ المزامنة…','Synchronizing…'),synced:t('تمت المزامنة','Synchronized'),
    busy:t('تبويب آخر يزامن التقدّم','Another tab is synchronizing'),
    review:t('تحتاج المزامنة إلى مراجعة','Synchronization needs review'),
    unavailable:t('المزامنة غير متاحة حاليًا','Synchronization unavailable')
  };
  function button(text,fn,primary=false) {
    const b=el('button',text,primary?'button':'button alt');b.type='button';b.disabled=working;b.addEventListener('click',fn);return b;
  }
  function setFeedback(text){feedbackText=text;feedback.textContent=text;}
  async function run(fn) {
    if(working)return;
    const before=progress.status().token;
    working=true;setFeedback('');render();
    try {await fn(before);}catch{if(progress.status().token===before)setFeedback(t('تعذّر إكمال العملية. حاول مجددًا.','Could not complete the operation. Please retry.'));}
    finally{working=false;render();}
  }
  function metric(label,value){const item=el('div','','student-sync-metric');item.append(el('small',label),el('strong',value));return item;}
  function render() {
    const v=progress.status();
    if(scopeToken!==v.token) {scopeToken=v.token;preview=null;selection.clear();feedbackText='';}
    body.replaceChildren();
    const status=el('p',statusLabels[v.status]||statusLabels.unavailable,'student-sync-state');
    status.dataset.syncState=v.status;status.setAttribute('role','status');
    body.append(status,el('p',t('تزامن هذه الميزة علامات إكمال 7 فصول واجتياز 8 مختبرات Java فقط. لا تُرفَع الدرجات أو الأكواد أو الملاحظات أو سجل الامتحانات.','This pilot syncs only completion of 7 Java chapters and 8 labs. Scores, code, notes and exam history are not uploaded.'),'student-note'));
    const controls=el('div','','student-sync-actions');
    if(v.mode==='account'&&v.enabled) {
      const metrics=el('div','','student-sync-metrics');
      metrics.append(metric(t('الفصول المكتملة','Completed chapters'),v.effective.completedChapters.length+' / 7'),
        metric(t('المختبرات المجتازة','Passed labs'),v.effective.passedLabs.length+' / 8'),
        metric(t('تغييرات معلّقة','Pending changes'),String(v.pendingCount)));
      body.append(metrics);
      const timestamp=v.lastSyncedAt===null?'—':new Intl.DateTimeFormat(typeof masarLanguage!=='undefined'&&masarLanguage==='en'?'en':'ar-JO',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v.lastSyncedAt));
      body.append(el('p',t('آخر تحقق ناجح من تقدّم الخادم: ','Last successful server progress check: ')+timestamp,'student-note'),
        el('p',t('التغييرات المعلّقة محفوظة على هذا الجهاز. يستطيع من يستخدم ملف المتصفح نفسه الوصول إلى البيانات المخزنة على الجهاز.','Pending edits are stored on this device. Someone with access to the same browser profile may access locally stored data.'),'student-note'));
      if(['review','unavailable','busy'].includes(v.status))controls.append(button(t('إعادة التحقق','Retry verification'),()=>run(async()=>{await progress.recheck();})));
      if(v.paused)controls.append(button(t('استئناف المزامنة','Resume sync'),()=>run(async()=>{await progress.resume();}),true));
      else {
        controls.append(button(t('مزامنة الآن','Sync now'),()=>run(async()=>{await progress.flush();}),true),
          button(t('إيقاف مؤقت','Pause sync'),()=>{
            if(v.pendingCount&&!confirm(t('ستبقى التغييرات المعلّقة محفوظة لهذا الحساب. متابعة؟','Pending changes remain queued for this account. Continue?')))return;
            void run(async()=>{preview=null;selection.clear();await progress.pause();});
          }),
          button(t('نسخ تقدّم من هذا الجهاز','Copy device progress'),()=>{
            preview=progress.preview();selection.clear();setFeedback('');render();
          }));
      }
    } else if(v.mode==='device'&&v.status==='device-only') {
      body.append(el('p',t('التفعيل اختياري. يبدأ من تقدّم حسابك في الخادم، ولا يرفع تقدّم هذا الجهاز تلقائيًا.','Opt-in is optional. It starts from your server account progress and never uploads device progress automatically.'),'student-note'));
      controls.append(button(t('تفعيل مزامنة الفصول والمختبرات','Enable chapter and lab sync'),()=>run(async()=>{await progress.enable();}),true));
    } else if(v.mode==='blocked') {
      controls.append(button(t('إعادة التحقق','Retry verification'),()=>run(async()=>{await progress.recheck();})));
    }
    body.append(controls);
    if(preview&&v.mode==='account'&&!v.paused){
      const box=el('fieldset','','student-sync-copy');
      box.append(el('legend',t('اختر تقدّمك لنسخه','Select your progress to copy')),
        el('p',t('قد يكون تقدّم هذا المتصفح لشخص آخر. اختر ما يخصّك فقط. لا يُحذف الأصل ولا تُلغى إنجازات الخادم.','Device progress may belong to someone else. Select only your own work. Copying does not erase the original or remove server completions.'),'student-note'));
      if(preview.chapterWarning||preview.labWarning)box.append(el('p',t('توجد بيانات محلية غير صالحة. لم تُعرض القيم التالفة.','Some device values are invalid and have been excluded.'),'student-note'));
      const choices=el('div','','student-sync-choices');
      for(const [kind,values,existing] of [['chapter',preview.chapters,v.confirmed.completedChapters],['lab',preview.labs,v.confirmed.passedLabs]]) {
        for(const n of values){
          const key=kind+':'+n,already=existing.includes(n);
          const input=el('input');input.type='checkbox';input.checked=already||selection.has(key);input.disabled=working||already;
          const label=el('label');label.append(input,el('span',(kind==='chapter'?t('الفصل ','Chapter '):t('المختبر ','Lab '))+n+(already?t(' — موجود في الحساب',' — already in account'):'')));
          input.addEventListener('change',()=>{if(input.checked)selection.add(key);else selection.delete(key);submit.disabled=working||!selection.size;});
          choices.append(label);
        }
      }
      if(!choices.children.length)choices.append(el('p',t('لا يوجد تقدّم محلي صالح للنسخ.','No eligible device progress to copy.')));
      const submit=button(t('تأكيد نسخ المحدد','Confirm selected copy'),()=>run(async before=>{
        const changes=[...selection].map(key=>{const [kind,n]=key.split(':');return {kind,number:Number(n),completed:true};});
        const ok=await progress.copy(changes);
        if(progress.status().token!==before)return;
        if(ok){preview=null;selection.clear();setFeedback(t('تم تأكيد وجود التقدّم المحدد في حسابك.','Selected progress confirmed in your account.'));}
        else setFeedback(t('لم يُؤكَّد النسخ إلى الخادم. راجع حالة المزامنة قبل إعادة المحاولة.','Cloud copy was not confirmed. Review sync status before retrying.'));
      }),true);
      submit.disabled=working||!selection.size;
      box.append(choices,submit,button(t('إغلاق المعاينة','Close preview'),()=>{preview=null;selection.clear();render();}));
      body.append(box);
    }
    feedback.textContent=feedbackText;
  }
  window.addEventListener('masar-progress-change',render);
  render();
})();
