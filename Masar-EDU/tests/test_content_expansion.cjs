'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const E=require('../dist/advanced-exam-engine'),G=require('../coding-grade.cjs'),D=require('../dist/adaptive-engine'),base=require('./content-baseline.json');
const legacy=require('../content/question-bank.json'),advanced=require('../content/advanced-exam.json'),coding=require('../content/coding-assessment.json'),traps=require('../content/exam-traps.json'),meta=require('../content/analytics-concepts.json');
const bank=[...legacy.map(E.fromLegacy),...advanced];
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const norm=s=>String(s??'').toLowerCase().replace(/\s+/g,'').replace(/[“”]/g,'"');
test('legacy content is byte-semantically unchanged; target distribution reached',()=>{
 for(const [file,v] of Object.entries(base)){const all=require('../content/'+file);assert.equal(hash(all.slice(0,v.count)),v.sha256,file);}
 assert.equal(bank.length,320);assert.equal(coding.length,55);assert.equal(traps.length,40);
 const counts=(a)=>[1,2,3,4,5,6,7].map(c=>a.filter(q=>q.chapter===c).length);
 assert.deepEqual(counts(bank),[20,35,55,35,50,60,65]);assert.deepEqual(counts(coding),[0,4,9,6,9,12,15]);
});
test('IDs, mappings, gradeability, exact duplicate records and variant families',()=>{
 const ids=new Set(),content=new Set();for(const q of [...bank,...coding,...traps]){const id=q.reviewId||(q.id.startsWith('coding:')||q.id.startsWith('trap:')?q.id:'advanced:'+q.id);assert(!ids.has(id),id);ids.add(id);assert(meta.tags[id]?.length,id);for(const tag of meta.tags[id])assert(Object.hasOwn(meta.concepts,tag),tag);}
 for(const q of advanced.slice(76)){const sig=[q.prompt,q.code,q.methods].map(norm).join('|');assert(!content.has(sig),q.id);content.add(sig);assert(q.explanation);assert.equal(E.grade(q,q.answer).fraction,1,q.id);if(q.choices)assert.equal(new Set(q.choices).size,q.choices.length,q.id);for(const v of q.variants||[])assert.equal(E.grade({...q,...v},v.answer).fraction,1,q.id);}
 assert.equal(new Set(coding.map(q=>q.title)).size,55);assert.equal(new Set(advanced.map(q=>q.id)).size,250);
});
test('new coding coverage, direct method harness, edge index bounds',()=>{
 for(const q of coding.slice(16)){assert(q.cases.some(c=>c.public));if(q.cases.length>1)assert(q.cases.some(c=>!c.public));assert.equal(new Set(q.cases.map(c=>c.input)).size,q.cases.length,q.id);for(const n of meta.edgeCases[q.id]||[])assert(n>=1&&n<=q.cases.length);assert(q.reference&&q.starter&&q.explanation);if(q.chapter===7){assert(q.methodHarness?.includes('Main.'),q.id);assert(q.kind==='method');}}
 const q=coding.at(-1),runs=q.cases.map((c,i)=>({status:'ok',output:i?'wrong':c.expected})),r=G.score(q,q.cases,{compile:{status:'ok'},runs},true);assert.equal(r.fraction,1/q.cases.length);assert(r.directMethod);assert.equal(r.status,'partial');
});
test('all expanded content published in browser and available to adaptive engine',()=>{
 global.window={};require('../dist/analytics-meta');require('../dist/advanced-exam-data');require('../dist/coding-data');const m=window.MasarAnalyticsMeta,items=D.catalog(m,window.masarAdvancedQuestions,window.masarCodingQuestions);assert.equal(items.length,375);assert(items.every(q=>q.tags.length));assert(!window.masarCodingQuestions.some(q=>q.reference||q.cases||q.methodHarness));assert.equal(m.bank.filter(q=>q.kind==='bank'||q.kind==='coding').length,375);
 const page=fs.readFileSync(path.join(__dirname,'../dist/chapters/7/index.html'),'utf8');assert(page.includes('data-methods-lab'));assert(page.includes('countUppercase'));assert(page.includes('Constructors'));
});
