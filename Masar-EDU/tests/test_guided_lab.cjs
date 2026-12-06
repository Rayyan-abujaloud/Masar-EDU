'use strict';
const assert=require('node:assert/strict');
const {compileJava,executeJava,traceJavaLab}=require('../dist/java-runtime.js');
const exercises=require('../content/exercises.json');
const normalize=s=>s.replace(/\r\n?/g,'\n').split('\n').map(l=>l.replace(/[ \t]+$/,'')).join('\n').replace(/\n+$/,'');
let count=0;
for(const ex of exercises){for(const [input,expected] of ex.cases){const p=compileJava(ex.model),actual=executeJava(p,input),trace=traceJavaLab(p,input);assert.equal(normalize(actual),normalize(expected));assert.equal(trace.output,actual);assert.equal(trace.error,'');assert(trace.frames.length);assert(trace.frames.every(f=>typeof f.function==='string'));count++;}}
const code='public class Main { public static void main(String[] args) { int sum=0; for(int i=1;i<=3;i++){sum+=i;} if(sum==6){System.out.println(sum);} } }';
const trace=traceJavaLab(compileJava(code));assert.equal(trace.output,'6\n');assert.equal(trace.frames.filter(f=>f.event==='loop').length,3);assert(trace.frames.some(f=>f.event==='condition'&&f.detail==='true'));assert(trace.frames.some(f=>f.variables.some(v=>v.name==='sum'&&v.value==='6')));
const limit=traceJavaLab(compileJava('public class Main { public static void main(String[] args) { for(int i=0;i<500;i++){ } System.out.println("done"); }}'));assert(limit.truncated);assert(limit.frames.length<=200);assert.equal(limit.output,'done\n');
console.log(`${count} official grading fixtures passed; guided loop, condition, variable and trace limit passed.`);
