'use strict';
(() => {
 const key='masar-mistakes-v1', day=86400000;
 const read=()=>{try{const x=JSON.parse(localStorage.getItem(key)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch{return {};}};
 const list=()=>Object.values(read()).filter(x=>x&&typeof x.id==='string'&&Array.isArray(x.history));
 const due=(r,now=Date.now())=>r.dueAt<=now;
 function record(id,correct,source,answer='',now=Date.now(),grade=null){
   if(!/^(coding:c\d+|advanced:a\d+(?:-v\d+)?|bank:[1-7]-\d+|practice:\d+|trap:(?:[1-9]|[12]\d|30))$/.test(id||''))return false;
   const data=read();let r=data[id];
   if(source==='review'&&(!r||!due(r,now)))return false;
   if(source!=='advanced-exam'&&!(source==='review'&&id.startsWith('coding:')))window.MasarAnalyticsEvents?.record(id,source,grade?.earned??Number(!!correct),grade?.max??1,now,{assisted:grade?.assisted});
   if(!r&&correct)return true;
   if(!r)r={id,wrong:0,streak:0,dueAt:now,history:[]};
   if(source==='review'&&!due(r,now))return false;
   r.history.push({at:now,source,correct:!!correct,answer:String(answer).slice(0,1500)});
   if(!correct){r.wrong++;r.streak=0;r.dueAt=source==='review'?now+600000:now;}
   else if(source==='review'){r.streak=Math.min(2,r.streak+1);r.dueAt=now+(r.streak===2?7*day:day);}
   data[id]=r;
   try{localStorage.setItem(key,JSON.stringify(data));window.dispatchEvent(new Event('masar-review-change'));return true;}catch{return false;}
 }
 function refresh(){const count=list().filter(r=>due(r)).length;document.querySelectorAll('[data-review-due]').forEach(el=>{el.textContent=count?'('+count+')':'';});}
 window.MasarReview={list,record,due};window.addEventListener('masar-review-change',refresh);window.addEventListener('storage',refresh);document.addEventListener('DOMContentLoaded',refresh);
})();
