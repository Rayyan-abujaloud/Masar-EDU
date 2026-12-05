'use strict';
(() => {
 const root=document.querySelector('[data-lesson]'); if(!root)return;
 const n=Number(root.dataset.lesson), key='masar-lesson-workspace-v1';
 const get=()=>{try{const v=JSON.parse(localStorage.getItem(key)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}};
 const change=fn=>{try{const v=get();fn(v);localStorage.setItem(key,JSON.stringify(v));return true;}catch{return false;}};
 const current=()=>get()[n]||{};
 const bookmark=root.querySelector('[data-bookmark]'), bookmarkStatus=root.querySelector('[data-bookmark-status]'), saved=root.querySelector('[data-saved-lessons]');
 const note=root.querySelector('[data-lesson-note]'), noteStatus=root.querySelector('[data-note-status]');
 const failed=()=>ui('تعذّر الحفظ في هذا المتصفح.','Could not save in this browser.');
 function refreshSaved(){
  const data=get(), marked=!!data[n]?.saved;
  bookmark.setAttribute('aria-pressed',String(marked));bookmark.textContent=marked?ui('إزالة الحفظ','Remove bookmark'):ui('حفظ الفصل','Bookmark chapter');
  saved.replaceChildren();
  for(let i=1;i<=7;i++)if(data[i]?.saved){const a=document.createElement('a');a.href='/chapters/'+i+'/';a.textContent=lessonName(a.getAttribute('href'));saved.append(a);}
  if(!saved.children.length){const p=document.createElement('small');p.textContent=ui('لا توجد فصول محفوظة.','No saved chapters yet.');saved.append(p);}
 }
 bookmark.addEventListener('click',()=>{const ok=change(v=>{v[n]={...v[n],saved:!v[n]?.saved};});refreshSaved();bookmarkStatus.textContent=ok?ui('تم تحديث المحفوظات.','Bookmarks updated.'):failed();});
 note.value=typeof current().note==='string'?current().note:'';
 note.addEventListener('input',()=>{noteStatus.textContent=ui('تغييرات غير محفوظة.','Unsaved changes.');});
 root.querySelector('[data-save-note]').addEventListener('click',()=>{const ok=change(v=>{v[n]={...v[n],note:note.value};});noteStatus.textContent=ok?ui('تم حفظ الملاحظة.','Note saved.'):failed();});
 refreshSaved();window.addEventListener('storage',e=>{if(e.key===key||e.key===null)refreshSaved();});
 const resume=root.querySelector('[data-lesson-resume]'), previousY=Number(current().y)||0;
 resume.hidden=previousY<100;resume.addEventListener('click',()=>window.scrollTo({top:Math.min(previousY,1000000),behavior:'instant'}));
 let timer, moved=false;
 const savePosition=()=>{if(moved)change(v=>{v[n]={...v[n],y:Math.round(window.scrollY)};});};
 window.addEventListener('scroll',()=>{moved=true;clearTimeout(timer);timer=setTimeout(savePosition,250);},{passive:true});window.addEventListener('pagehide',savePosition);
 function addCopy(head,getText){const btn=document.createElement('button');btn.type='button';btn.className='lesson-copy';btn.textContent=ui('نسخ','Copy');btn.addEventListener('click',async()=>{try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(getText());else{const el=document.createElement('textarea');el.value=getText();el.style.position='fixed';el.style.opacity='0';document.body.append(el);el.select();const ok=document.execCommand('copy');el.remove();if(!ok)throw Error('copy');}btn.textContent=ui('تم النسخ','Copied');}catch{btn.textContent=ui('تعذّر النسخ','Copy failed');}setTimeout(()=>{btn.textContent=ui('نسخ','Copy');},1800);});head.append(btn);}
 root.querySelectorAll('.codebox').forEach(box=>addCopy(box.querySelector('.editor-head'),()=>[...box.querySelectorAll('.code-line')].map(line=>line.textContent).join('\n')));
 root.querySelectorAll('.lesson-output').forEach(box=>addCopy(box.querySelector('figcaption'),()=>box.querySelector('samp').textContent));
 const check=root.querySelector('[data-lesson-check]'), feedback=check.querySelector('[data-lesson-feedback]'), explanation=check.querySelector('[data-lesson-explanation]');
 const reset=()=>{feedback.hidden=true;explanation.hidden=true;check.querySelectorAll('.lesson-option').forEach(x=>x.classList.remove('is-correct','is-wrong'));};
 let recorded=false;check.addEventListener('change',()=>{recorded=false;reset();});
 check.querySelector('[data-check-answer]').addEventListener('click',()=>{reset();const answer=check.querySelector('input:checked');feedback.hidden=false;const correct=answer?.value===check.dataset.correct;feedback.classList.toggle('wrong',!correct);if(!answer){feedback.textContent=ui('اختر إجابة أولًا.','Choose an answer first.');return;}if(!recorded){window.MasarReview?.record(check.dataset.reviewId,correct,'quick',check.querySelectorAll('.lesson-option span')[Number(answer.value)]?.textContent||'');recorded=true;}answer.closest('.lesson-option').classList.add(correct?'is-correct':'is-wrong');feedback.textContent=correct?ui('إجابة صحيحة.','Correct.'):ui('إجابة غير صحيحة. راجع التفسير وحاول مجددًا.','Not quite. Review the explanation and try again.');explanation.hidden=false;});
})();
