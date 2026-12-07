'use strict';
const bank=require('./content/coding-assessment.json');
const byId=new Map(bank.map(q=>[q.id,q]));
const normalize=s=>String(s??'').replace(/\r\n?/g,'\n').replace(/[ \t]+$/gm,'').replace(/\n+$/,'');
function score(q, cases, report, final){
 if(!report||!report.compile||!Array.isArray(report.runs))throw Error('Invalid grader output');
 const compiled=report.compile.status==='ok';
 if(compiled&&report.runs.length!==cases.length)throw Error('Incomplete grader output');
 const rows=cases.map((c,i)=>{const r=report.runs[i];const passed=compiled&&r.status==='ok'&&normalize(r.output)===normalize(c.expected);return {number:i+1,public:c.public,passed,status:!compiled?'not-run':passed?'passed':r.status==='ok'?'wrong-answer':r.status,...(c.public||final?{input:c.input,expected:c.expected,output:r?.output??'',diagnostic:r?.diagnostic??''}:{})};});
 const passed=rows.filter(r=>r.passed).length;
 return {fraction:passed/cases.length,earned:q.points*passed/cases.length,max:q.points,passed,total:cases.length,status:!compiled?(report.compile.status==='timeout'?'compile-timeout':'compile-error'):passed===cases.length?'accepted':passed?'partial':'failed',diagnostic:report.compile.diagnostic,rows,final,directMethod:!!q.methodHarness,...(final?{reference:q.reference,explanation:q.explanation}:{})};
}
module.exports={bank,byId,score};
