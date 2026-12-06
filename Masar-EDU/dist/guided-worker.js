'use strict';
importScripts('/java-runtime.js');
self.onmessage=({data})=>{
 try { self.postMessage({trace:traceJavaLab(compileJava(data.source),data.input)}); }
 catch(e){self.postMessage({error:String(e.message)});}
};
