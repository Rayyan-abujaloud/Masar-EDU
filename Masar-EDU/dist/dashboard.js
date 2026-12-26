'use strict';
(() => {
  const weekKey = 'masar-study-daily-v2';
  const chart = document.querySelector('[data-week-chart]');
  const nextList = document.querySelector('[data-next-list]');
  function render() {
    const progress = loadProgress();
    let daily = {}, passed = readPassedLabs();
    try {
      daily = JSON.parse(localStorage.getItem(weekKey) || '{}') || {};
    } catch { /* No browser storage: show only known progress. */ }
    document.querySelector('[data-dashboard-labs]').textContent = ['checking','blocked'].includes(progressStatus())?'—':passed.length;
    const date = new Date();
    const days = Array.from({length:7}, (_,i) => {
      const day = new Date(date.getFullYear(),date.getMonth(),date.getDate()-6+i);
      const key = [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
      const value = Number(daily[key]);
      return {day,ms:Number.isFinite(value)&&value>=0?value:0};
    });
    const format = ms => {
      const mins = Math.floor(ms/60000), hours = Math.floor(mins/60), rest=mins%60;
      if (!mins && ms) return ui('أقل من دقيقة','Under a minute');
      return hours ? ui(hours+' س'+(rest?' '+rest+' د':''),hours+' h'+(rest?' '+rest+' min':'')) : ui(mins+' د',mins+' min');
    };
    const total=days.reduce((sum,d)=>sum+d.ms,0), max=Math.max(60000,...days.map(d=>d.ms));
    document.querySelector('[data-week-total]').textContent=format(total);
    document.querySelector('[data-week-note]').textContent=ui('وقت ونشاط الدراسة على هذا المتصفح فقط.','Study time and activity are device-local only.');
    chart.setAttribute('aria-label',ui('نشاط آخر سبعة أيام','Study activity over the last seven days'));
    chart.replaceChildren();
    for(const {day,ms} of days) {
      const col=document.createElement('div'); col.className='activity-day';
      const label=new Intl.DateTimeFormat(masarLanguage==='en'?'en':'ar-JO',{weekday:'short'}).format(day);
      const full=new Intl.DateTimeFormat(masarLanguage==='en'?'en':'ar-JO',{weekday:'long',month:'short',day:'numeric'}).format(day);
      col.setAttribute('aria-label',full+': '+format(ms)); col.title=full+': '+format(ms);
      const track=document.createElement('span'); track.className='activity-track'; track.setAttribute('aria-hidden','true');
      const bar=document.createElement('span'); bar.style.height=Math.max(2,ms/max*100)+'%'; bar.className=ms?'has-activity':'no-activity';
      track.append(bar); const caption=document.createElement('span'); caption.textContent=label; col.append(track,caption); chart.append(col);
    }
    if(['checking','blocked'].includes(progressStatus())){nextList.textContent=ui('التقدّم غير متاح بعد.','Progress not yet available.');return;}
    const chapter=Array.from({length:7},(_,i)=>i+1).find(n=>!progress.done.includes(n));
    const lab=Array.from({length:8},(_,i)=>i+1).find(n=>!passed.includes(n));
    const tasks=[];
    if(chapter) tasks.push({path:'/chapters/'+chapter+'/',label:lessonName('/chapters/'+chapter+'/'),type:ui('الفصل التالي','Next chapter')});
    if(lab) tasks.push({path:'/labs/'+lab+'/',label:lessonName('/labs/'+lab+'/'),type:ui('مختبر لم يُجتز بعد','Next unpassed lab')});
    tasks.push({path:'/exam/java/practice/',label:ui('اختبار Java التدريبي'),type:progress.score===null?ui('تقييم فهمك','Check your understanding'):ui('إعادة المحاولة','Try again')});
    nextList.replaceChildren();
    for(const task of tasks) {
      const a=document.createElement('a'); a.href=task.path; const text=document.createElement('span');
      const name=document.createElement('strong'); name.textContent=task.label;
      const type=document.createElement('small'); type.textContent=task.type; text.append(type,name);
      const arrow=document.createElement('span'); arrow.className='task-arrow'; arrow.setAttribute('aria-hidden','true'); arrow.textContent=masarLanguage==='en'?'→':'←';
      a.append(text,arrow); nextList.append(a);
    }
  }
  render(); window.addEventListener('pageshow',render);
  window.addEventListener('masar-progress-change',render);
  window.addEventListener('storage',event=>{if(!event.key||event.key===weekKey||event.key===storageKey||event.key.startsWith('masar-java-lab-'))render();});
})();
