'use strict';
const assert=require('node:assert/strict'),E=require('../dist/advanced-exam-engine'),fresh=require('../content/advanced-exam.json'),bank=[...require('../content/question-bank.json').map(E.fromLegacy),...fresh];
const c={mode:'progressive',count:20,minutes:45,chapters:[1,2,3,4,5,6,7],levels:[1,2,3,4,5]};
assert.equal(new Set(bank.map(q=>q.id)).size,bank.length);
for(const q of bank){assert(q.chapter>=1&&q.chapter<=7&&q.level>=1&&q.level<=5&&q.explanation);assert.equal(E.grade(q,q.answer).fraction,1,q.id);assert.equal(E.grade(q,undefined).earned,0,q.id);if(q.choices&&!['order','multi'].includes(q.type))assert(q.choices.includes(q.answer),q.id);}
for(let i=0;i<60;i++){for(const [mode,n,points] of [['mid',20,30],['final',30,50]]){const s=E.start(bank,{...c,mode});assert.equal(s.questions.length,n);assert.equal(E.result(s).max,points);assert.equal(new Set(s.questions.map(q=>q.id)).size,n);assert(s.questions.every((q,i)=>!i||q.level>=s.questions[i-1].level));assert(s.questions.every(q=>E.blueprint[mode].chapters.includes(q.chapter)));assert.equal(new Set(s.questions.map(q=>q.chapter)).size,E.blueprint[mode].chapters.length);for(const [type,count] of Object.entries(E.blueprint[mode].quotas))assert.equal(s.questions.filter(q=>q.type===type).length,count);}}
const progressive=E.start(bank,c,1000);assert.deepEqual([1,2,3,4,5].map(l=>progressive.questions.filter(q=>q.level===l).length),[2,4,6,5,3]);assert(!E.expired(progressive,progressive.deadline-1));assert(E.expired(progressive,progressive.deadline));
assert(E.start(bank,{...c,mode:'hard',count:10}).questions.every(q=>q.level>=4));assert(E.start(bank,{...c,mode:'boss',count:5}).questions.every(q=>q.level===5));assert.throws(()=>E.start(bank,{...c,chapters:[1],count:60}));
const table=fresh.find(q=>q.type==='table');let a=table.answer.map((x,i)=>i%2===0?x:'');assert.equal(E.grade(table,a).fraction,.5);assert.equal(E.grade(table,[]).earned,0);
const variants=fresh.find(q=>q.variants);const v=E.instantiate(variants,()=>.1,0);assert(v.variant);assert.notEqual(E.instantiate(variants,()=>.1,v.variant).variant||0,v.variant);
const ad=E.start(bank,{...c,mode:'adaptive',count:5,minutes:0});assert.equal(ad.questions[0].level,2);assert(!E.advance(bank,ad));ad.answers[0]=ad.questions[0].answer;assert(E.advance(bank,ad));assert.equal(ad.questions[1].level,3);ad.answers[1]='definitely incorrect';assert(E.advance(bank,ad));assert.equal(ad.questions[2].level,2);assert.equal(new Set(ad.questions.map(q=>q.id)).size,3);
console.log(`${bank.length} base question grading checks; 120 randomized blueprint checks; difficulty, partial credit, variants, adaptive and timer passed`);
// Final polish: short progressive exam retains all five levels if the bank permits.
const ten=E.start(bank,{...c,count:10});assert.deepEqual([1,2,3,4,5].map(l=>ten.questions.filter(q=>q.level===l).length),[1,2,3,2,2]);
assert.equal(fresh.find(q=>q.id==='a61').level,3);
assert.equal(fresh.slice(0,76).filter(q=>q.level===5).length,8);
console.log('Final polish: revised difficulty, 10-question progressive mix, stable a61 ID passed');
