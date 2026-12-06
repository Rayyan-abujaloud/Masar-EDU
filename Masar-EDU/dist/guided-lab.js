'use strict';
(() => {
 const root=document.querySelector('[data-java-lab]');if(!root)return;
 const t=(a,b)=>ui(a,b),el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 const button=(label,fn)=>{const b=el('button','vl-btn',label);b.type='button';b.onclick=fn;return b;};
 const source=root.querySelector('#java-source'),input=root.querySelector('#java-input');
 const launch=button(t('تتبّع بصري','Visual Debug'),()=>open());root.querySelector('.lab-controls .actions').append(launch);
 const host=el('section','vl vl-guided');host.hidden=true;root.after(host);
 let worker=null,timer=null,session=null,index=0,prediction=null;
 const heading=el('div','vl-head');heading.append(el('strong','vl-title',t('التتبّع التعليمي','Guided Debug')),el('span','vl-muted',t('اختياري · لا يؤثر على التصحيح','Optional · grading unchanged')));const close=button(t('إغلاق','Close'),()=>{stop();host.hidden=true;});heading.append(close);host.append(heading);
 const info=el('p','vl-muted',t('يستخدم نفس محرك مختبر Java 1 داخل المتصفح؛ لا يحتاج Docker. لا يضيف دعمًا للميزات خارج المنهج.','Uses the same Java 1 browser engine; no Docker required. Does not extend the language subset.'));host.append(info);
 const label=el('label','',t('توقّع الناتج قبل التشغيل (اختياري)','Predict output before running (optional)'));const guess=el('textarea');guess.rows=2;guess.spellcheck=false;guess.dir='ltr';guess.placeholder='Expected output';label.append(guess);host.append(label);
 const actions=el('div','vl-actions');const start=button(t('ابدأ التتبّع','Record trace'),()=>record());const stopBtn=button(t('إيقاف','Stop'),()=>{stop();status.textContent=t('تم إيقاف التتبّع.','Trace stopped.');});actions.append(start,stopBtn);host.append(actions);const status=el('p','vl-muted');status.setAttribute('role','status');host.append(status);const results=el('div');host.append(results);
 function stop(){clearTimeout(timer);worker?.terminate();worker=null;start.disabled=false;stopBtn.disabled=true;}
 stopBtn.disabled=true;
 function open(){host.hidden=false;host.scrollIntoView({block:'nearest'});}
 const normalize=s=>s.replace(/\r\n?/g,'\n').split('\n').map(l=>l.replace(/[ \t]+$/,'')).join('\n').replace(/\n+$/,'');
 function record(){if(worker)return;session=null;results.replaceChildren();const code=source.value;const stdin=input.value;prediction=guess.value.trim()?guess.value:null;start.disabled=true;stopBtn.disabled=false;status.textContent=t('جارٍ تسجيل التنفيذ…','Recording execution…');
  try{worker=new Worker('/guided-worker.js');}catch(e){stop();status.textContent=t('تعذّر إنشاء محرك التتبّع.','Unable to start trace worker.');return;}const w=worker;
  w.onmessage=({data})=>{if(worker!==w)return;stop();if(!data.trace){status.textContent=data.error||'Trace unavailable';return;}session={trace:data.trace,sources:{'Main.java':code},entry:'Main.java'};index=0;status.textContent=t('تم تسجيل التنفيذ. التتبّع لا يحفظ علامة المختبر.','Trace recorded. No lab grade is saved.');draw();};
  w.onerror=e=>{e.preventDefault();if(worker===w){stop();status.textContent=t('تعذّر تسجيل التنفيذ.','Trace failed.');}};
  timer=setTimeout(()=>{if(worker===w){stop();status.textContent=t('انتهت مهلة التتبّع.','Trace timed out.');}},2500);w.postMessage({source:code,input:stdin});
 }
 function seek(i){index=Math.max(0,Math.min(session.trace.frames.length,i));draw();}
 function draw(){if(!session)return;results.replaceChildren();const {trace,sources}=session,frames=trace.frames,f=frames[index],prev=frames[index-1];const controls=el('div','vl-actions');const back=button(t('السابق','Back'),()=>seek(index-1));back.disabled=index===0;const next=button(t('الخطوة التالية','Next step'),()=>seek(index+1));next.disabled=index===frames.length;controls.append(back,next,button(t('البداية','Start'),()=>seek(0)),el('span','vl-muted',`${Math.min(index+1,frames.length)} / ${frames.length}`));results.append(controls);const range=el('input','vl-range');range.type='range';range.min=0;range.max=frames.length;range.value=index;range.setAttribute('aria-label','Trace step');range.onchange=()=>seek(Number(range.value));results.append(range);
  const msg=el('p','vl-muted',!f?t('انتهى السجل.','End of recording.'):f.event==='condition'?t('نتيجة الشرط: ','Condition result: ')+f.detail:f.event==='after'?(f.detail==='declaration'?t('تم تعريف المتغير؛ راقب القيمة بعد التهيئة.','Variable declared; inspect its initialized value.'):t('تم تنفيذ التعبير؛ راقب التغييرات والمخرجات.','Expression executed; inspect changes and output.')):f.event==='loop'?t('بدأت دورة حلقة؛ الشرط يسمح بالتنفيذ.','Loop body entered; condition permits execution.'):f.event==='call'?t('دخول الدالة.','Function entered.'):f.event==='return'?t('خروج الدالة: ','Function returned: ')+(f.detail||''):t('القيم قبل تنفيذ السطر المحدد.','Values before this statement.'));results.append(msg);
  const pre=el('pre');pre.dir='ltr';const lines=sources['Main.java'].split('\n'),line=f?.line||prev?.line||1;const from=Math.max(0,line-5),to=Math.min(lines.length,line+4);for(let i=from;i<to;i++){pre.append(el('span','vl-line'+(f&&i+1===line?' active':''),String(i+1).padStart(3,' ')+'  '+lines[i]));}results.append(pre);
  const output=el('pre');output.textContent=f?Array.from(trace.output).slice(0,f.outputLength).join('')||'—':trace.output||'—';results.append(el('strong','','Output'),output);if(trace.error)results.append(el('p','vl-wrong',trace.error));if(trace.truncated)results.append(el('p','vl-muted',t('تم بلوغ حد التسجيل.','Trace limit reached.')));
  if(prediction!==null&&!trace.error&&!trace.outputTruncated){const ok=normalize(prediction)===normalize(trace.output);results.append(el('p',ok?'vl-ok':'vl-wrong',ok?t('توقّع الناتج صحيح.','Output prediction correct.'):t('التوقّع مختلف عن الناتج الفعلي. انتقل إلى نهاية السجل للمقارنة.','Prediction differs. Go to the end of the trace to compare.')));}
  if(window.MasarVisualLab){const panel=el('div');results.append(panel);window.MasarVisualLab.render(panel,session,index,seek,'beginner');}
 }
 window.addEventListener('pagehide',stop);
})();
