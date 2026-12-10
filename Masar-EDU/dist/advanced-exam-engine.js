'use strict';
(function(g){
 const norm=s=>String(s??'').replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n').map(l=>l.replace(/[ \t]+$/,'')).join('\n');
 const compact=s=>String(s??'').replace(/\s+/g,'');
 const types={mcq:1,tf:1,output:2,error:2,fill:3,table:4,multi:2,order:2,compare:2};
 const marks=q=>q.type==='coding'?q.points:types[q.type]||1;
 const shuffle=(a,r=Math.random)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 function grade(q,a,receipt){let fraction=0;const answered=hasAnswer(q,a);
  if(answered){if(q.type==='coding'){fraction=receipt?.final===true&&Number.isFinite(receipt.fraction)?Math.max(0,Math.min(1,receipt.fraction)):0;}
   else if(q.type==='table'){fraction=q.answer.filter((v,i)=>String(a[i]??'').trim()!==''&&String(a[i]).trim()===String(v).trim()).length/q.answer.length;}
   else if(q.type==='multi'){fraction=Array.isArray(a)&&new Set(a).size===q.answer.length&&a.length===q.answer.length&&q.answer.every(v=>a.includes(v))?1:0;}
   else if(q.type==='order'){fraction=Array.isArray(a)&&a.length===q.answer.length&&q.answer.every((v,i)=>v===a[i])?1:0;}
   else if(q.type==='fill'){fraction=[q.answer,...(q.alternatives||[])].some(v=>compact(v)===compact(a))?1:0;}
   else if(q.type==='output'){fraction=norm(a)===norm(q.answer)?1:0;}
   else fraction=a===q.answer?1:0;}
  return {answered,fraction,earned:fraction*(q.points||marks(q)),max:q.points||marks(q)};
 }
 function hasAnswer(q,a){return Array.isArray(a)?a.some(v=>v!==null&&v!==undefined&&String(v).trim()!==''):a!==null&&a!==undefined&&String(a).trim()!=='';}
 function fromLegacy(q){const levels={"1-1":1,"1-2":1,"2-1":2,"2-2":2,"2-3":1,"3-1":2,"3-2":3,"3-3":2,"3-4":4,"4-1":2,"4-2":2,"4-3":3,"5-1":2,"5-2":2,"5-3":3,"5-4":2,"6-1":3,"6-2":2,"6-3":3,"6-4":3,"7-1":2,"7-2":3,"7-3":2,"7-4":3};return {...q,id:'legacy-'+q.id,reviewId:'bank:'+q.id,level:levels[q.id]||(q.chapter<=2?1:2),type:q.kind==='trace'?'output':'mcq'};}
 function instantiate(q,r,previous){const {variants,...base}=q;const pool=[base,...(variants||[]).map((v,i)=>({...base,...v,variant:i+1}))];const unseen=pool.filter(v=>(v.variant||0)!==previous);const chosen=shuffle(unseen.length?unseen:pool,r)[0];return {...chosen,reviewId:chosen.reviewId||'advanced:'+q.id+(chosen.variant?'-v'+chosen.variant:''),points:marks(chosen),choices:chosen.type==='order'?chosen.choices:chosen.choices?shuffle(chosen.choices,r):undefined};}
 const blueprint={mid:{chapters:[1,2,3,4,5],minutes:60,quotas:{mcq:8,tf:4,output:4,error:2,fill:2}},final:{chapters:[1,2,3,4,5,6,7],minutes:90,quotas:{mcq:10,tf:4,output:8,error:4,fill:4}}};
 function eligible(bank,c){return bank.filter(q=>(!c.chapters||c.chapters.includes(q.chapter))&&(!c.types||c.types.includes(q.type))&&(!c.levels||c.levels.includes(q.level))&&(!c.ids||c.ids.includes(q.id)));}
 function select(bank,c,r=Math.random){let pool=eligible(bank,c), chosen=[];
  if(blueprint[c.mode]){const bp=blueprint[c.mode];pool=eligible(bank,{chapters:bp.chapters});const remaining={...bp.quotas};for(const chapter of bp.chapters){const candidates=shuffle(pool.filter(q=>q.chapter===chapter&&remaining[q.type]>0),r).sort((a,b)=>remaining[b.type]-remaining[a.type]);if(!candidates.length)throw Error('No eligible question for chapter '+chapter);const q=candidates[0];chosen.push(q);remaining[q.type]--; }for(const [type,n] of Object.entries(remaining)){const subset=pool.filter(q=>q.type===type&&!chosen.some(x=>x.id===q.id));if(subset.length<n)throw Error('Not enough '+type+' questions'); // balance difficulty by taking from level groups in descending order for code questions
    const groups=[1,2,3,4,5].map(l=>shuffle(subset.filter(q=>q.level===l),r));const order=type==='mcq'||type==='tf'?[0,1,2,3,4]:[4,3,2,1,0];let picked=[];while(picked.length<n){for(const i of order){if(groups[i].length&&picked.length<n)picked.push(groups[i].shift());}}chosen.push(...picked);}}
  else {if(c.mode==='hard')pool=pool.filter(q=>q.level>=4);if(c.mode==='boss')pool=pool.filter(q=>q.level===5);const n=c.count;if(!Number.isInteger(n)||n<1||n>60||pool.length<n)throw Error('Only '+pool.length+' matching questions');
   if(c.mode==='boss'){chosen=shuffle(pool.filter(q=>q.level===5),r).slice(0,n);if(chosen.length<n)throw Error('Not enough expert questions');}
   else if(c.mode==='progressive'||c.mode==='hard'){const ratios=c.mode==='hard'?[0,0,0,0.55,0.45]:[.1,.2,.3,.25,.15];const groups=ratios.map((_,i)=>shuffle(pool.filter(q=>q.level===i+1),r));const quotas=ratios.map(x=>Math.floor(n*x));const ranked=ratios.map((x,i)=>({i,frac:n*x-quotas[i]})).sort((a,b)=>b.frac-a.frac||b.i-a.i);let remaining=n-quotas.reduce((a,b)=>a+b,0);for(const x of ranked){if(remaining<=0)break;if(ratios[x.i]>0){quotas[x.i]++;remaining--;}}for(let i=0;i<5;i++){const take=Math.min(groups[i].length,quotas[i]);chosen.push(...groups[i].splice(0,take));}const left=shuffle(groups.flat(),r);chosen.push(...left.slice(0,n-chosen.length));}
   else chosen=shuffle(pool,r).slice(0,n);
  }
  return chosen.sort((a,b)=>a.level-b.level).map(q=>instantiate(q,r,c.previous?.[q.id]));
 }
 function nextAdaptive(bank,c,used,level,r=Math.random){const available=eligible(bank,c).filter(q=>!used.includes(q.id));if(!available.length)return null;const nearest=Math.min(...available.map(q=>Math.abs(q.level-level)));const q=shuffle(available.filter(q=>Math.abs(q.level-level)===nearest),r)[0];return instantiate(q,r,c.previous?.[q.id]);}
 function start(bank,c,now=Date.now(),r=Math.random){const bp=blueprint[c.mode],minutes=bp?bp.minutes:c.minutes;const adaptive=c.mode==='adaptive';if(adaptive&&eligible(bank,c).length<c.count)throw Error('Not enough matching questions');const questions=adaptive?[nextAdaptive(bank,c,[],2,r)]:select(bank,c,r);if(!questions.length||!questions[0])throw Error('No matching questions');return {id:globalThis.crypto?.randomUUID?.()||String(now)+'-'+Math.random(),version:1,config:c,questions,answers:{},flags:[],index:0,started:now,deadline:minutes?now+minutes*60000:null,times:{},target:adaptive?c.count:questions.length,status:'active',practice:adaptive||!!c.practice};}
 function expired(s,now=Date.now()){return s.deadline!==null&&now>=s.deadline;}
 function result(s){const rows=s.questions.map((q,i)=>({q,a:s.answers[i],...grade(q,s.answers[i],s.codingGrades?.[i]),ms:s.times[i]||0}));return {rows,earned:rows.reduce((n,x)=>n+x.earned,0),max:rows.reduce((n,x)=>n+x.max,0),answered:rows.filter(x=>x.answered).length};}
 function advance(bank,s,r=Math.random){const i=s.questions.length-1,q=s.questions[i];if(s.config.mode!=='adaptive'||!hasAnswer(q,s.answers[i])||s.questions.length>=s.target)return false;const level=Math.max(1,Math.min(5,q.level+(grade(q,s.answers[i]).fraction===1?1:-1)));const next=nextAdaptive(bank,s.config,s.questions.map(q=>q.id),level,r);if(!next)return false;s.questions.push(next);s.index=s.questions.length-1;return true;}
 const api={norm,marks,grade,hasAnswer,fromLegacy,instantiate,blueprint,eligible,select,start,expired,result,advance};if(typeof module!=='undefined')module.exports=api;else g.MasarExamEngine=api;
})(globalThis);
