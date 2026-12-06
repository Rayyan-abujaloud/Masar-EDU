'use strict';

// Educational Java subset. Programs are parsed into data and interpreted.
// The runtime exposes only the console, Scanner input and selected Math/String methods.
const primitiveNames = new Set(['int', 'double', 'boolean', 'char', 'String', 'Scanner', 'void']);
const modifiers = new Set(['public', 'private', 'protected', 'static', 'final']);
const reserved = new Set([...primitiveNames, ...modifiers, 'class', 'import', 'package', 'if', 'else',
  'while', 'do', 'for', 'switch', 'case', 'default', 'break', 'continue', 'return', 'new', 'true', 'false']);
const binary = new Map([
  ['=', 1], ['+=', 1], ['-=', 1], ['*=', 1], ['/=', 1], ['%=', 1],
  ['||', 3], ['&&', 4], ['==', 5], ['!=', 5], ['<', 6], ['<=', 6], ['>', 6], ['>=', 6],
  ['+', 7], ['-', 7], ['*', 8], ['/', 8], ['%', 8]
]);

class JavaError extends Error {
  constructor(message, line) {
    super(line ? 'السطر ' + line + ' — ' + message : message);
  }
}
const syntax = (token, message) => { throw new JavaError(message, token.line); };
const value = (type, data) => ({type, data});
const VOID = value('void');
const UNINITIALIZED = Symbol('uninitialized');
const BREAK = Object.freeze({kind:'break'});
const CONTINUE = Object.freeze({kind:'continue'});

function lex(source) {
  const pattern = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?|[A-Za-z_$][\w$]*|\+\+|--|[=!<>+\-*\/%]=|&&|\|\||[(){}[\].,;:?+\-*\/%<>=!]/y;
  const tokens = [];
  let line = 1;
  for (let index = 0; index < source.length;) {
    if (source.startsWith('/*', index) && source.indexOf('*/', index + 2) < 0) {
      throw new JavaError('تعليق بلا إغلاق.', line);
    }
    pattern.lastIndex = index;
    const match = pattern.exec(source);
    if (!match) throw new JavaError('رمز أو نص غير مدعوم قرب ' + JSON.stringify(source.slice(index, index + 12)) + '.', line);
    const text = match[0];
    if (!/^(?:\s|\/\/|\/\*)/.test(text)) tokens.push({text, line});
    line += (text.match(/\n/g) || []).length;
    index = pattern.lastIndex;
  }
  tokens.push({text:'<EOF>',line});
  return tokens;
}

class Parser {
  constructor(tokens) { this.tokens = tokens; this.index = 0; this.depth = 0; this.loop = 0; this.switch = 0; }
  peek() { return this.tokens[this.index]; }
  accept(text) {
    if (this.peek().text !== text) return false;
    this.index++;
    return true;
  }
  need(text) {
    const token = this.peek();
    if (!this.accept(text)) syntax(token, 'متوقّع ' + text + ' قبل ' + token.text + '.');
    return token;
  }
  name() {
    const token = this.peek();
    if (!/^[A-Za-z_$][\w$]*$/.test(token.text) || reserved.has(token.text)) syntax(token, 'متوقّع اسم صالح.');
    this.index++;
    return token.text;
  }
  type({voidAllowed = false, arrayAllowed = false} = {}) {
    const token = this.peek();
    if (!primitiveNames.has(token.text) || (!voidAllowed && token.text === 'void')) syntax(token, 'نوع غير مدعوم في هذا المختبر: ' + token.text + '.');
    this.index++;
    if (arrayAllowed && token.text === 'String' && this.accept('[')) {
      this.need(']');
      return 'String[]';
    }
    return token.text;
  }
  program() {
    if (this.accept('package')) {
      this.name();
      while (this.accept('.')) this.name();
      this.need(';');
    }
    while (this.accept('import')) {
      this.need('java');
      this.need('.');
      this.need('util');
      this.need('.');
      if (!this.accept('*')) this.need('Scanner');
      this.need(';');
    }
    this.accept('public');
    this.need('class');
    this.name();
    this.need('{');
    const methods = new Map();
    while (!this.accept('}')) {
      const at = this.peek();
      const flags = new Set();
      while (modifiers.has(this.peek().text)) flags.add(this.tokens[this.index++].text);
      const type = this.type({voidAllowed:true});
      const name = this.name();
      this.need('(');
      const params = [];
      if (!this.accept(')')) {
        do { params.push({type:this.type({arrayAllowed:true}), name:this.name()}); } while (this.accept(','));
        this.need(')');
      }
      if (!flags.has('static')) syntax(at, 'المحرّر يدعم الدوال static في هذا المختبر.');
      if (methods.has(name)) syntax(at, 'استخدم اسمًا مختلفًا لكل دالة في هذا المحرّر.');
      if (new Set(params.map(p=>p.name)).size !== params.length) syntax(at, 'توجد أسماء معاملات مكرّرة.');
      methods.set(name,{type, params, code:this.block(), line:at.line});
    }
    this.need('<EOF>');
    const main=methods.get('main');
    if (!main || main.type!=='void' || main.params.length!==1 || main.params[0].type!=='String[]') {
      throw new JavaError('اكتب نقطة البداية: public static void main(String[] args).', main?.line);
    }
    return methods;
  }
  block() {
    const at = this.need('{');
    const body = [];
    while (!this.accept('}')) body.push(this.statement());
    return {kind:'block',body,line:at.line};
  }
  statement() {
    if (++this.depth > 120) syntax(this.peek(), 'تداخل الشيفرة كبير.');
    try { return this.parseStatement(); } finally { this.depth--; }
  }
  parseStatement() {
    const at = this.peek(), line=at.line;
    if (at.text === '{') return this.block();
    if (this.accept(';')) return {kind:'block',body:[],line};
    if (this.accept('if')) {
      const condition=this.condition(), yes=this.statement();
      const no=this.accept('else')?this.statement():null;
      return {kind:'if',condition,yes,no,line};
    }
    if (this.accept('while')) {
      return {kind:'loop',condition:this.condition(),body:this.loopBody(),line};
    }
    if (this.accept('do')) {
      const body=this.loopBody();
      this.need('while');
      const condition=this.condition();
      this.need(';');
      return {kind:'loop',condition,body,first:true,line};
    }
    if (this.accept('for')) {
      this.need('(');
      const initial=this.peek().text===';'?[]:
        this.looksLikeDeclaration()? [this.declaration()] : this.expressionList().map(expr=>({kind:'expression',expr,line}));
      this.need(';');
      const condition=this.peek().text===';'?null:this.expression();
      this.need(';');
      const update=this.peek().text===')'?[]:this.expressionList();
      this.need(')');
      return {kind:'loop',initial,condition,update,body:this.loopBody(),line};
    }
    if (this.accept('switch')) {
      const selector=this.condition();
      this.need('{');
      const cases=[];
      let defaultSeen=false;
      this.switch++;
      try {
        while (!this.accept('}')) {
          let key = null;
          if (this.accept('case')) key=this.expression();
          else {
            const atDefault=this.need('default');
            if (defaultSeen) syntax(atDefault,'توجد أكثر من حالة default.');
            defaultSeen=true;
          }
          this.need(':');
          const body=[];
          while (!['case','default','}'].includes(this.peek().text)) body.push(this.statement());
          cases.push({key,body});
        }
      } finally { this.switch--; }
      return {kind:'switch',selector,cases,line};
    }
    if (this.accept('break') || this.accept('continue')) {
      if (!this.loop && !(at.text==='break' && this.switch)) syntax(at, 'لا توجد حلقة أو حالة مناسبة لـ ' + at.text + '.');
      this.need(';');
      return {kind:at.text,line};
    }
    if (this.accept('return')) {
      const expr=this.peek().text===';'?null:this.expression();
      this.need(';');
      return {kind:'return',expr,line};
    }
    const stmt=this.looksLikeDeclaration()?this.declaration():{kind:'expression',expr:this.expression(),line};
    this.need(';');
    return stmt;
  }
  loopBody() {
    this.loop++;
    try { return this.statement(); } finally { this.loop--; }
  }
  looksLikeDeclaration() {
    return primitiveNames.has(this.peek().text) || this.peek().text==='final';
  }
  declaration() {
    const line=this.peek().line;
    const constant=this.accept('final'), type=this.type(), declarations=[];
    do {
      const name=this.name(), expr=this.accept('=')?this.expression():null;
      declarations.push({name,expr});
    } while (this.accept(','));
    return {kind:'declaration',type,constant,declarations,line};
  }
  condition() {
    this.need('(');
    const expr=this.expression();
    this.need(')');
    return expr;
  }
  expressionList() {
    const expressions=[];
    do { expressions.push(this.expression()); } while (this.accept(','));
    return expressions;
  }
  callArgs() {
    this.need('(');
    if(this.accept(')')) return [];
    const args=this.expressionList();
    this.need(')');
    return args;
  }
  expression(min = 1) {
    if (++this.depth > 120) syntax(this.peek(), 'التعبير أطول من الحد المدعوم.');
    try {
      let left=this.prefix();
      for (;;) {
        const token=this.peek(), op=token.text;
        if (min<=2 && this.accept('?')) {
          const yes=this.expression();
          this.need(':');
          left={kind:'ternary',condition:left,yes,no:this.expression(2),line:token.line};
          continue;
        }
        const priority=binary.get(op);
        if(!priority || priority<min) return left;
        this.index++;
        const right=this.expression(priority===1?1:priority+1);
        left={kind:priority===1?'assign':'binary',op,left,right,line:token.line};
      }
    } finally { this.depth--; }
  }
  prefix() {
    const token=this.peek(), text=token.text;
    if (['!','-','+','++','--'].includes(text)) {
      this.index++;
      if (++this.depth > 120) syntax(token, 'التعبير أطول من الحد المدعوم.');
      try { return {kind:'unary',op:text,expr:this.prefix(),line:token.line}; } finally { this.depth--; }
    }
    let expr;
    if (this.accept('(')) { expr=this.expression(); this.need(')'); }
    else if (this.accept('new')) {
      this.need('Scanner');
      this.need('('); this.need('System'); this.need('.'); this.need('in'); this.need(')');
      expr={kind:'scanner',line:token.line};
    } else if (text==='true' || text==='false' || /^(\d|\.\d|["'])/.test(text)) {
      this.index++;
      expr={kind:'literal',val:this.literal(token),line:token.line};
    } else {
      const name=this.name();
      expr={kind:'variable',name,line:token.line};
    }
    for (;;) {
      if (this.accept('.')) expr={kind:'member',object:expr,name:this.name(),line:token.line};
      else if (this.peek().text==='(') expr={kind:'call',target:expr,args:this.callArgs(),line:token.line};
      else if (this.accept('++') || this.accept('--')) {
        return {kind:'unary',op:this.tokens[this.index-1].text,post:true,expr,line:token.line};
      } else return expr;
    }
  }
  literal(token) {
    const text=token.text;
    if(text==='true'||text==='false') return value('boolean',text==='true');
    if(/^[\"']/.test(text)){
      const escapes={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',"'":"'",'"':'"','\\':'\\'};
      const decoded=text.slice(1,-1).replace(/\\(.)/g,(_,key)=>{
        if(!Object.hasOwn(escapes,key)) syntax(token,'رمز escape غير مدعوم: \\' + key + '.');
        return escapes[key];
      });
      if(text[0]==="'" && decoded.length!==1) syntax(token,'يجب أن تتكوّن قيمة char من حرف واحد.');
      return value(text[0]==="'"?'char':'String',decoded);
    }
    const type=/[.eE]/.test(text)?'double':'int', number=Number(text);
    if(type==='int' && number>2147483647) syntax(token,'الرقم خارج نطاق int.');
    return value(type,number);
  }
}

class Scope {
  constructor(parent = null) { this.parent=parent; this.entries=new Map(); }
  lookup(name, line) {
    if (this.entries.has(name)) return this.entries.get(name);
    if (this.parent) return this.parent.lookup(name,line);
    throw new JavaError('الاسم غير معرّف: ' + name + '.',line);
  }
  declare(name,entry,line) {
    if(this.entries.has(name)) throw new JavaError('المتغيّر معرّف مسبقًا في النطاق نفسه: ' + name + '.',line);
    this.entries.set(name,entry);
  }
}
const isNumeric = item => ['int','double','char'].includes(item.type);
const numberOf = (item,line) => {
  if (!isNumeric(item)) throw new JavaError('متوقّع رقم.',line);
  return item.type==='char'?item.data.charCodeAt(0):item.data;
};
const truth = (item,line) => {
  if(item.type!=='boolean') throw new JavaError('يجب أن تكون نتيجة الشرط true أو false.',line);
  return item.data;
};
function convert(item,type,line) {
  if (type===item.type) return item;
  if(type==='double' && (item.type==='int'||item.type==='char')) return value('double',numberOf(item,line));
  if(type==='double' && item.type==='long') return value('double',item.data);
  if(type==='int' && item.type==='char') return value('int',numberOf(item,line));
  throw new JavaError('لا يمكن تحويل ' + item.type + ' إلى ' + type + '.',line);
}
function show(item,line) {
  if(item.type==='double' && Number.isFinite(item.data)) {
    if(Object.is(item.data,-0)) return '-0.0';
    if(Number.isInteger(item.data) && Math.abs(item.data)<1e7) return item.data+'.0';
  }
  if (['String','char','boolean','int','long','double'].includes(item.type)) return String(item.data);
  throw new JavaError('هذه القيمة لا يمكن طباعتها.',line);
}
function same(left,right,line) {
  if(isNumeric(left)&&isNumeric(right)) return numberOf(left,line)===numberOf(right,line);
  if(left.type===right.type && ['String','boolean'].includes(left.type)) return left.data===right.data;
  throw new JavaError('أنواع غير قابلة للمقارنة.',line);
}

class Runtime {
  constructor(methods,input,trace=null) {
    this.trace=trace; this.traceStack=[];
    this.methods=methods; this.input=input; this.cursor=0; this.output=''; this.steps=0; this.calls=0;
  }
  step(line) {
    if(++this.steps>50000) throw new JavaError('توقّف التنفيذ. افحص شرط الحلقة وعدد التكرارات.',line);
  }
  run() { this.invoke('main',[value('String[]',[])],1); return this.output; }
  capture(line,scope,event='line',detail='') {
    if(!this.trace || this.trace.truncated) return;
    const variables=[], seen=new Set();
    for(let sc=scope;sc&&variables.length<16;sc=sc.parent){
      for(const [name,e] of sc.entries){
        if(seen.has(name))continue;seen.add(name);
        const v=e.val;
        const text=v===UNINITIALIZED?'(uninitialized)':v.type==='Scanner'?'Scanner':v.type==='String[]'?'String[0]':String(v.data).slice(0,180);
        variables.push({name,type:e.type,value:text});if(variables.length>=16)break;
      }
    }
    const stack=this.traceStack.slice(-20).reverse().map(f=>({file:'Main.java',function:f.name,line:f.line}));
    const item={file:'Main.java',line,event,detail,function:this.traceStack.at(-1)?.name||'main',depth:this.traceStack.length,stack,variables,outputLength:Array.from(this.output.slice(0,16000)).length};
    const size=JSON.stringify(item).length;
    if(this.trace.frames.length>=200||this.trace.size+size>240000){this.trace.truncated=true;return;}
    this.trace.size+=size;this.trace.frames.push(item);
  }
  invoke(name,args,line) {
    const method=this.methods.get(name);
    if(!method) throw new JavaError('الدالة غير معرّفة: '+name+'.',line);
    if(args.length!==method.params.length) throw new JavaError('عدد معاملات الدالة غير صحيح.',line);
    if(++this.calls>48) throw new JavaError('استدعاءات متداخلة كثيرة. افحص شرط التوقّف.',line);
    const scope=new Scope();
    method.params.forEach((p,i)=>scope.declare(p.name,{type:p.type,val:convert(args[i],p.type,line)},line));
    if(this.trace){this.traceStack.push({name,line:method.line});this.capture(method.line,scope,'call');}
    try {
      const result=this.exec(method.code,scope);
      const returned=convert(result?.kind==='return'?result.val:VOID,method.type,line);
      if(this.trace)this.capture(method.line,scope,'return',returned.type==='void'?'void':String(returned.data).slice(0,180));
      return returned;
    } finally { this.calls--; if(this.trace)this.traceStack.pop(); }
  }
  exec(stmt,scope) {
    if(!this.trace)return this.execBody(stmt,scope);
    if(this.traceStack.length)this.traceStack.at(-1).line=stmt.line;
    if(stmt.kind!=='block')this.capture(stmt.line,scope,'line',stmt.kind);
    const result=this.execBody(stmt,scope);
    if(stmt.kind==='declaration'||stmt.kind==='expression')this.capture(stmt.line,scope,'after',stmt.kind);
    return result;
  }
  execBody(stmt,scope) {
    const {kind,line}=stmt;
    this.step(line);
    if(kind==='block') return this.statements(stmt.body,new Scope(scope));
    if(kind==='if') {
      const decision=truth(this.eval(stmt.condition,scope),line);
      if(this.trace)this.capture(line,scope,'condition',String(decision));
      if(decision) return this.exec(stmt.yes,new Scope(scope));
      return stmt.no?this.exec(stmt.no,new Scope(scope)):null;
    }
    if(kind==='loop') return this.loop(stmt,new Scope(scope));
    if(kind==='switch') return this.choose(stmt,scope);
    if(kind==='break') return BREAK;
    if(kind==='continue') return CONTINUE;
    if(kind==='return') return {kind,val:stmt.expr?this.eval(stmt.expr,scope):VOID};
    if(kind==='expression') { this.eval(stmt.expr,scope); return null; }
    if(kind==='declaration') {
      for(const d of stmt.declarations){
        const val=d.expr?convert(this.eval(d.expr,scope),stmt.type,line):UNINITIALIZED;
        scope.declare(d.name,{type:stmt.type,val,constant:stmt.constant},line);
      }
      return null;
    }
    throw new JavaError('تعليمة غير مدعومة.',line);
  }
  statements(stmts,scope) {
    for(const stmt of stmts){
      const outcome=this.exec(stmt,scope);
      if(outcome) return outcome;
    }
    return null;
  }
  loop(stmt,scope) {
    this.statements(stmt.initial||[],scope);
    let first=stmt.first;
    while(first || !stmt.condition || truth(this.eval(stmt.condition,scope),stmt.line)) {
      this.step(stmt.line);
      if(this.trace)this.capture(stmt.line,scope,'loop');
      first=false;
      const outcome=this.exec(stmt.body,new Scope(scope));
      if(outcome===BREAK) return null;
      if(outcome?.kind==='return') return outcome;
      for(const update of stmt.update||[]) this.eval(update,scope);
    }
    return null;
  }
  choose(stmt,scope) {
    const selector=this.eval(stmt.selector,scope);
    let start=-1,fallback=-1;
    for(let i=0;i<stmt.cases.length;i++){
      const {key}=stmt.cases[i];
      if(key===null) fallback=i;
      else if(same(selector,this.eval(key,scope),stmt.line)){start=i;break;}
    }
    if(start<0) start=fallback;
    if(start<0) return null;
    const bodyScope=new Scope(scope);
    for(let i=start;i<stmt.cases.length;i++){
      const outcome=this.statements(stmt.cases[i].body,bodyScope);
      if(outcome) return outcome===BREAK?null:outcome;
    }
    return null;
  }
  entry(node,scope) {
    if(node.kind!=='variable') throw new JavaError('العملية تحتاج اسم متغيّر.',node.line);
    return scope.lookup(node.name,node.line);
  }
  read(entry,line) {
    if(entry.val===UNINITIALIZED) throw new JavaError('أعطِ المتغيّر قيمة قبل استخدامه.',line);
    return entry.val;
  }
  set(entry,item,line) {
    if(entry.constant && entry.val!==UNINITIALIZED) throw new JavaError('لا يمكن تعديل متغيّر final.',line);
    entry.val=convert(item,entry.type,line);
    return entry.val;
  }
  eval(node,scope) {
    const {kind,line,op}=node;
    this.step(line);
    if(kind==='literal') return node.val;
    if(kind==='variable') return this.read(this.entry(node,scope),line);
    if(kind==='scanner') return value('Scanner',{closed:false});
    if(kind==='ternary') return this.eval(truth(this.eval(node.condition,scope),line)?node.yes:node.no,scope);
    if(kind==='assign') {
      const entry=this.entry(node.left,scope);
      if(op==='=') return this.set(entry,this.eval(node.right,scope),line);
      const old=this.read(entry,line);
      const computed=this.operation(op[0],old,this.eval(node.right,scope),line);
      const narrowed=entry.type==='int'&&computed.type==='double'?value('int',computed.data|0):computed;
      return this.set(entry,narrowed,line);
    }
    if(kind==='unary') {
      if(op==='++'||op==='--') {
        const entry=this.entry(node.expr,scope), previous=this.read(entry,line);
        let next=this.operation(op[0],previous,value('int',1),line);
        if(entry.type==='char') next=value('char',String.fromCharCode(next.data));
        this.set(entry,next,line);
        return node.post?previous:next;
      }
      const item=this.eval(node.expr,scope);
      if(op==='!') return value('boolean',!truth(item,line));
      const number=numberOf(item,line), sign=op==='-'?-1:1;
      return item.type==='double'?value('double',sign*number):value('int',(sign*number)|0);
    }
    if(kind==='binary') {
      const left=this.eval(node.left,scope);
      if(op==='&&'||op==='||') {
        const flag=truth(left,line);
        return value('boolean',(op==='&&'?flag:!flag)?truth(this.eval(node.right,scope),line):flag);
      }
      return this.operation(op,left,this.eval(node.right,scope),line);
    }
    if(kind==='call') return this.call(node.target,node.args.map(arg=>this.eval(arg,scope)),scope,line);
    throw new JavaError('تعبير غير مدعوم.',line);
  }
  operation(op,left,right,line) {
    if(op==='+' && (left.type==='String'||right.type==='String')) {
      const text=show(left,line)+show(right,line);
      if(text.length>12000) throw new JavaError('النص تجاوز الحجم المسموح.',line);
      return value('String',text);
    }
    if(op==='=='||op==='!=') {
      if(left.type==='String'||right.type==='String') throw new JavaError('لمقارنة النصوص استخدم String.equals في هذا المحرّر.',line);
      return value('boolean',same(left,right,line)===(op==='=='));
    }
    const a=numberOf(left,line), b=numberOf(right,line);
    if(op==='<') return value('boolean',a<b);
    if(op==='<=') return value('boolean',a<=b);
    if(op==='>') return value('boolean',a>b);
    if(op==='>=') return value('boolean',a>=b);
    const type=left.type==='double'||right.type==='double'?'double':'int';
    if(type==='int' && b===0 && (op==='/'||op==='%')) throw new JavaError('القسمة على صفر.',line);
    if(type==='int' && op==='*') return value(type,Math.imul(a,b));
    const result={'+':()=>a+b,'-':()=>a-b,'*':()=>a*b,'/':()=>a/b,'%':()=>a%b}[op]();
    return value(type,type==='int'?result|0:result);
  }
  call(target,args,scope,line) {
    if(target.kind==='variable') return this.invoke(target.name,args,line);
    if(target.kind!=='member') throw new JavaError('استدعاء غير مدعوم.',line);
    const {name,object}=target;
    if(object.kind==='member' && object.object.kind==='variable' && object.object.name==='System' && object.name==='out') {
      if(!['print','println'].includes(name)||args.length>1||(name==='print'&&args.length!==1)) {
        throw new JavaError('استخدم System.out.print أو System.out.println.',line);
      }
      if(args.length) this.output+=show(args[0],line);
      if(name==='println') this.output+='\n';
      if(this.output.length>12000) throw new JavaError('المخرجات تجاوزت الحد المسموح.',line);
      return VOID;
    }
    if(object.kind==='variable' && object.name==='Math') return this.math(name,args,line);
    const receiver=this.eval(object,scope);
    if(receiver.type==='Scanner') return this.scan(receiver,name,args,line);
    if(receiver.type==='String') return this.stringMethod(receiver.data,name,args,line);
    throw new JavaError('الدالة غير متاحة في محرّر المختبر: '+name+'.',line);
  }
  math(name,args,line) {
    const allowed={abs:1,sqrt:1,pow:2,max:2,min:2,round:1,ceil:1,floor:1};
    if(!Object.hasOwn(allowed,name)||args.length!==allowed[name]) throw new JavaError('دالة Math أو عدد معاملات غير مدعوم.',line);
    const numbers=args.map(item=>numberOf(item,line));
    const result=Math[name](...numbers);
    if(name==='round') {
      if(Number.isNaN(result)) return value('long',0);
      if(!Number.isSafeInteger(result)) throw new JavaError('نتيجة Math.round خارج نطاق الأعداد المدعوم.',line);
      return value('long',result);
    }
    const floating=['sqrt','pow','ceil','floor'].includes(name)||args.some(item=>item.type==='double');
    return value(floating?'double':'int',floating?result:result|0);
  }
  scan(receiver,name,args,line) {
    if(args.length) throw new JavaError('دوال Scanner هنا من دون معاملات.',line);
    if(name==='close'){receiver.data.closed=true;return VOID;}
    if(receiver.data.closed) throw new JavaError('Scanner مغلق.',line);
    if(name==='nextLine'){
      if(this.cursor>=this.input.length) throw new JavaError('أضف سطر إدخال في خانة Terminal input.',line);
      const end=this.input.indexOf('\n',this.cursor), stop=end<0?this.input.length:end;
      const result=this.input.slice(this.cursor,stop);
      this.cursor=end<0?stop:stop+1;
      return value('String',result);
    }
    if(!['next','nextInt','nextDouble','nextBoolean'].includes(name)) throw new JavaError('دالة Scanner غير مدعومة: '+name+'.',line);
    const match=/\s*(\S+)/y;
    match.lastIndex=this.cursor;
    const token=match.exec(this.input);
    if(!token) throw new JavaError('أضف المدخلات في خانة Terminal input.',line);
    this.cursor=match.lastIndex;
    const data=token[1];
    if(name==='next') return value('String',data);
    if(name==='nextInt' && /^[+-]?\d+$/.test(data) && Number(data)>=-2147483648 && Number(data)<=2147483647) return value('int',Number(data)|0);
    if(name==='nextDouble' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(data) && Number.isFinite(Number(data))) return value('double',Number(data));
    if(name==='nextBoolean' && /^(true|false)$/i.test(data)) return value('boolean',data.toLowerCase()==='true');
    throw new JavaError('المدخل '+JSON.stringify(data)+' غير مناسب لـ '+name+'.',line);
  }
  stringMethod(text,name,args,line) {
    if(name==='length' && args.length===0) return value('int',text.length);
    if(name==='equals' && args.length===1) return value('boolean',args[0].type==='String' && text===args[0].data);
    if(name==='indexOf' && args.length===1) return value('int',text.indexOf(show(args[0],line)));
    if(name==='toUpperCase' && !args.length) return value('String',text.toUpperCase());
    if(name==='toLowerCase' && !args.length) return value('String',text.toLowerCase());
    if((name==='charAt'&&args.length===1)||(name==='substring'&&[1,2].includes(args.length))){
      const start=convert(args[0],'int',line).data;
      const end=args.length===2?convert(args[1],'int',line).data:name==='charAt'?start+1:text.length;
      if(start<0||end<start||end>text.length) throw new JavaError('الفهرس خارج حدود النص.',line);
      return value(name==='charAt'?'char':'String',text.slice(start,end));
    }
    throw new JavaError('دالة String غير مدعومة: '+name+'.',line);
  }
}

function compileJava(source) {
  if(typeof source!=='string' || source.length>16000) throw new JavaError('حجم الشيفرة أكبر من حد المحرّر.');
  return new Parser(lex(source)).program();
}
function executeJava(program,input='') {
  if(typeof input!=='string'||input.length>4000) throw new JavaError('حجم المدخلات أكبر من حد المحرّر.');
  return new Runtime(program,input.replace(/\r\n?/g,'\n')).run();
}

function traceJavaLab(program,input='') {
  if(typeof input!=='string'||input.length>4000) throw new JavaError('حجم المدخلات أكبر من حد المحرّر.');
  const trace={frames:[],size:0,truncated:false};const runtime=new Runtime(program,input.replace(/\r\n?/g,'\n'),trace);
  let error='';try{runtime.run();}catch(e){error=String(e.message).slice(0,4000);}
  return {format:'masar-java-lab-trace-v1',frames:trace.frames,truncated:trace.truncated,output:runtime.output.slice(0,16000),outputTruncated:runtime.output.length>16000,error};
}
if(typeof module!=='undefined') module.exports={compileJava,executeJava,traceJavaLab};

