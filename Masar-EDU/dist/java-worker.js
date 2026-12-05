'use strict';
importScripts('/java-runtime.js');

function normalize(text) {
  return text.replace(/\r\n?/g,'\n').split('\n').map(line=>line.replace(/[ \t]+$/,'')).join('\n').replace(/\n+$/,'');
}
self.onmessage = ({data: job}) => {
  try {
    const program=compileJava(job.source);
    if(job.mode==='run'){
      self.postMessage({kind:'run',output:executeJava(program,job.input)});
      return;
    }
    if(job.requiredMethod){
      const method=program.get(job.requiredMethod);
      if(method?.type!=='double'||method.params.length!==1||method.params[0].type!=='double'){
        self.postMessage({kind:'error',message:'التصحيح يتطلب الدالة static double toFahrenheit(double celsius).'});
        return;
      }
    }
    const cases=job.tests.map(([input,expected])=>{
      try {
        const actual=executeJava(program,input);
        return {input,expected,actual,pass:normalize(actual)===normalize(expected)};
      } catch(error) {
        return {input,expected,pass:false,error:error.message};
      }
    });
    self.postMessage({kind:'grade',cases});
  } catch(error) {
    self.postMessage({kind:'error',message:error.message});
  }
};

