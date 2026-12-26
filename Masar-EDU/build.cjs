const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, 'dist');
const chapterNames = [
 ['مقدمة في البرمجة','Computers, programs & Java'],
 ['بنية برنامج Java','Syntax, identifiers & output'],
 ['العمليات والتعبيرات','Operators & precedence'],
 ['الإدخال والإخراج','Scanner & strings'],
 ['الشروط واتخاذ القرار','if, switch & ternary'],
 ['الحلقات والتكرار','while, for & nested loops'],
 ['الدوال والكائنات','Methods, constructors & this']
];
const labNames = ['تشغيل أول برنامج','تنسيق المخرجات','العمليات والإسناد','قراءة بيانات الطالب','القرارات والقوائم','while و do-while','for والأنماط','الدوال وتطبيقاتها'];
const chapter = n => '/chapters/' + n + '/';
const lab = n => '/labs/' + n + '/';
const javaCourse = '/courses/java/';
const javaBank = '/exam/java/';
const javaPractice = '/exam/java/practice/';
const advancedExam = '/exam/java/simulator/';
const codingRoute='/exam/java/coding/';
const codingQuestions=require('./content/coding-assessment.json');
const advancedQuestions = require('./content/advanced-exam.json');
const ExamEngine = require('./dist/advanced-exam-engine.js');
const bank = require('./content/question-bank.json');
const traps = require('./content/exam-traps.json');
const trapRoute = '/exam/java/traps/';
const chapterMinutes = [25,30,35,40,50,55,65];
const javaMinutes = chapterMinutes.reduce((total,minutes)=>total+minutes,0);
const escape = text => String(text).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt = text => escape(text).replace(/‹([^›]+)›/g, '<bdi dir="ltr" lang="en">$1</bdi>');

const navItems = [
 ['الرئيسية','/','⌂','الرئيسية'],['المواد الدراسية','/courses/','▤','المواد'],['مركز الامتحانات','/exam/','☷','الامتحانات'],['بيئة البرمجة','/studio/','⌘','Studio'],['دفتر ملاحظاتي','/notebook/','▤','الدفتر'],['تحليل الأداء','/progress/','▥','تقدّمي'],['التعلم التكيّفي','/learn/','◎','التعلم'],['المخطط الدراسي','/planner/','▦','المخطط'],
 ['الإشعارات','/notifications/','🔔︎','تنبيهات'],['حسابي','/account/','◎','حسابي'],['الإعدادات','/settings/','⚙','الإعدادات'],['حول المنصة','/about/','ⓘ','حول']
];
const subjects = [
 {symbol:'{ }',title:'أساسيات البرمجة بلغة Java',english:'Java Programming Fundamentals',description:'من أول برنامج إلى الشروط والحلقات والدوال. 7 فصول و8 مختبرات وأسئلة امتحان باللغة الإنجليزية.',url:javaCourse,minutes:javaMinutes},
 {symbol:'⌘',title:'أساسيات الشبكات',english:'Networking Fundamentals',description:'مفاهيم الشبكات، عناوين IP، وآلية نقل البيانات.'},
 {symbol:'[ ]',title:'البرمجة كائنية التوجّه',english:'Object-Oriented Programming · OOP',description:'الأصناف والكائنات والوراثة وتعدد الأشكال.'}
];
const catalog = [
 ...subjects.filter(subject=>subject.url).map(subject=>({title:subject.title,en:subject.english,url:subject.url,prefix:'مادة',released:true})),
 {title:'المخطط الدراسي',en:'Smart Study Planner',url:'/planner/',prefix:'Masar EDU'},
 {title:'التعلم التكيّفي',en:'Adaptive Learning',url:'/learn/',prefix:'Masar EDU'},
 {title:'بيئة البرمجة',en:'Masar Code Studio IDE Java Python SQL projects',url:'/studio/',prefix:'Masar EDU'},
 {title:'مراجعة الأخطاء',en:'Mistake Review weak topics spaced repetition',url:'/review/',prefix:'Masar EDU'},
 {title:'دفتر ملاحظاتي',en:'My Notebook notes bookmarks code snippets',url:'/notebook/',prefix:'Masar EDU'},
 {title:'الإشعارات',en:'Notifications',url:'/notifications/',prefix:'Masar EDU'},
 {title:'حسابي',en:'My account',url:'/account/',prefix:'الحساب'},
 {title:'حالة النظام',en:'System Health',url:'/system-health/',prefix:'Developer Center'},
 {title:'الإعدادات',en:'Settings',url:'/settings/',prefix:'الحساب'},
 {title:'حول المنصة',en:'About Masar EDU',url:'/about/',prefix:'Masar EDU'},
 ...chapterNames.map(([title,en], i) => ({title,en,url:chapter(i+1),prefix:'Java · الفصل '+(i+1)})),
 ...labNames.map((title,i) => ({title,en:'Lab '+(i+1),url:lab(i+1),prefix:'Java · مختبر '+(i+1)})),
 {title:'مركز الامتحانات',en:'Exam Center',url:'/exam/',prefix:'Masar EDU'},
 {title:'بنك أسئلة Java',en:'Java question bank tracing',url:javaBank,prefix:'الاختبارات'},
 {title:'اختبار Java التدريبي',en:'Java practice exam',url:javaPractice,prefix:'الاختبارات'},
 {title:'أفخاخ الامتحانات',en:'Exam Traps Java challenges',url:trapRoute,prefix:'Java'},
 {title:'مصطلحات الاختبار',en:'Exam keywords glossary',url:'/keywords/',prefix:'Java'},
 {title:'تحليل الأداء',en:'Student Analytics / Progress',url:'/progress/',prefix:'الحساب'}
];
const guide = ['guide-1.txt','guide-2.txt','guide-3.txt','guide-examples.txt','chapter7-methods.txt'].map(file =>
 fs.readFileSync(path.join(__dirname,'content',file),'utf8').replace(/^\uFEFF/,'')
).join('\n').split(/^# /m).slice(1).map(page => {
 const [title,...body] = page.trim().split(/\r?\n/);
 return {title,body};
});
function tokens(text) {
 const re = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\b(?:class|public|static|int|double|long|boolean|void|char|new|if|else|for|do|while|return|switch|case|break|default|true|false|import)\b|\b\d+(?:\.\d+)?\b)/g;
 let html='', pos=0;
 for (const m of text.matchAll(re)) {
   html += escape(text.slice(pos,m.index));
   const type=m[0].startsWith('//')?'comment':/^["']/.test(m[0])?'st':/^\d/.test(m[0])?'num':'kw';
   html += '<span class="'+type+'">'+escape(m[0])+'</span>';
   pos=m.index+m[0].length;
 }
 return html + escape(text.slice(pos));
}

function editor(code, file='Main.java') {
 return '<div class="codebox"><div class="editor-head"><b>'+escape(file)+'</b><span>JAVA</span></div><pre dir="ltr" aria-label="Java code"><code>'+code.split('\n').map(line=>'<span class="code-line">'+tokens(line)+'</span>').join('')+'</code></pre></div>';
}
function readBody(lines) {
 let html='', list='', block=null, blockType='', question=false;
 const closeList=()=>{if(list) html+='</'+list+'>';list='';};
 for (const line of lines) {
  if(line==='~~~' || (block===null && line==='~~~ output')) {
   closeList();
   if(block===null) {
    block=[];
    blockType=line==='~~~ output'?'output':'code';
   } else {
    const text=block.join('\n');
    html+=blockType==='output'
     ? '<figure class="lesson-output"><figcaption>الناتج المتوقع</figcaption><pre dir="ltr"><samp>'+escape(text)+'</samp></pre></figure>'
     : editor(text);
    block=null;
   }
   continue;
  }
  if(block!==null){block.push(line);continue;}
  if(!line.trim() || line.startsWith('@ ')) continue;
  const marker=line.match(/^(- |\d+\. )(.*)$/);
  if(marker){
   const type=marker[1]==='- '?'ul':'ol';
   if(list!==type){closeList();html+='<'+type+(type==='ol'?' dir="ltr" lang="en"':'')+'>';list=type;}
   html+='<li>'+fmt(marker[2])+'</li>';continue;
  }
  closeList();
  if(line.startsWith('## ')) html+='<h3>'+fmt(line.slice(3))+'</h3>';
  else if(line.startsWith('? ')){question=true;html+='<p class="question" dir="ltr" lang="en">'+escape(line.slice(2))+'</p>';}
  else if(line.startsWith('= ')){html+='<details><summary>الحل والتفسير</summary><p>'+fmt(line.slice(2))+'</p></details>';question=false;}
  else html+='<p>'+fmt(line)+'</p>';
 }
 closeList();
 if(block!==null||question) throw Error('Incomplete lesson source');
 return html;
}
const courseUnits = [
 {title:'مقدمة وبنية البرنامج',en:'Getting Started with Java',chapters:[1,2]},
 {title:'العمليات والإدخال والشروط',en:'Operators, Input & Decisions',chapters:[3,4,5]},
 {title:'الحلقات والدوال والكائنات',en:'Loops, Methods & Objects',chapters:[6,7]}
];
const shortChapterNames = ['Introduction to Programming','Java Program Structure','Operators & Expressions','Input & Output','Selection Statements','Loops','Methods & Objects'];
const chapterDescriptions = [
 'الحاسوب ولغات البرمجة وأول برنامج',
 'صياغة البرنامج والتسمية والطباعة',
 'الحساب والمقارنة وأولوية العمليات',
 'قراءة البيانات وعرضها',
 'الفروع الشرطية وتعدّد الحالات',
 'الحلقات البسيطة والمتداخلة',
 'الدوال والمعاملات والمُنشئات'
];
const brand = '<a class="brand masar-brand" href="/" aria-label="Masar EDU" dir="ltr"><span class="logo" aria-hidden="true">⟫</span><b>Masar</b><span>EDU</span></a>';
const navIcons = {
 '/':'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 '/courses/':'<path d="M12 7c-3-3-7-3-10-2v14c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2zm0 0v14"/>',
 '/exam/':'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h3"/>',
 '/review/':'<path d="M3 12a9 9 0 1 0 3-7M3 3v6h6m0 3 2 2 4-4"/>',
 '/notebook/':'<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M3 7h4M3 12h4M3 17h4M12 8h5m-5 4h5"/>',
 '/planner/':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3m4 0h3"/>',
 '/progress/':'<path d="M3 3v18h18M8 16v-4m5 4V8m5 8V5"/>',
 '/notifications/':'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 '/account/':'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 '/settings/':'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
 '/about/':'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
 '/studio/':'<path d="M4 5h16v14H4zM7 9l3 3-3 3m6 0h4"/>',
 '/labs/':'<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
};
const iconSvg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
function sidebarLink(title,url,icon,selected,number,compact) {
 const iconAttrs = number ? ' data-completion="'+number+'"' : ' aria-hidden="true"';
 const named = compact ? ' aria-label="'+escape(title)+'"' : '';
 const counter = url==='/notifications/'?'<span class="unread-count" data-unread hidden aria-hidden="true"></span>':'';
 return '<a class="side-link" href="'+url+'"'+named+(selected?' aria-current="page"':'')+'><span class="file"'+iconAttrs+'>'+(navIcons[url]&&!number?iconSvg(navIcons[url]):icon)+'</span><span class="label">'+title+'</span>'
  +(compact?'<span class="compact-label" aria-hidden="true">'+compact+'</span>':'')+counter+'</a>';
}
function examTabs(route){
 const selected=route===codingRoute?'coding':route===javaBank?'bank':route===trapRoute?'traps':route==='/review/'?'mistakes':'exams';
 const tabs=[['exams','/exam/','الامتحانات','Exams'],['bank',javaBank,'بنك الأسئلة','Question bank'],['coding',codingRoute,'التحديات البرمجية','Coding challenges'],['traps',trapRoute,'أفخاخ الامتحانات','Exam traps'],['mistakes','/review/','مراجعة الأخطاء','Mistake review'],['results','/exam/?tab=results','سجل النتائج','Results']];
 return '<div class="exam-center-nav" dir="rtl"><div class="ec-brand"><a href="/exam/" data-en="Exam Center">مركز الامتحانات</a><bdi dir="ltr">JAVA 1 / ASSESSMENTS</bdi></div><nav aria-label="Exam Center" class="ec-tabs">'+tabs.map(([key,url,ar,en])=>'<a href="'+url+'" data-ec-tab="'+key+'"'+(selected===key?' aria-current="page"':'')+'><span data-en="'+en+'">'+ar+'</span>'+(key==='mistakes'?'<bdi data-review-due></bdi>':'')+'</a>').join('')+'</nav></div>';
}
function shell(route,title,body,tab='') {
 const inExams = route.startsWith('/exam/') || route==='/review/';
 const examApp = route==='/exam/' || route===advancedExam || route===javaBank || route===codingRoute;
 const inCourse = [javaCourse,'/chapters/','/labs/','/keywords/'].some(prefix=>route.startsWith(prefix));
 const current = inExams ? '/exam/' : inCourse ? '/courses/' : route;
 const nav=navItems.map(([name,url,icon,compact],i)=>(i===0?'<p class="nav-section" data-en="Workspace">مساحة الدراسة</p>':url==='/account/'?'<hr><p class="nav-section" data-en="Preferences">التفضيلات</p>':'')+sidebarLink(name,url,icon,current===url,null,compact)).join('');
 const explorer=inCourse?'<nav class="course-explorer" aria-label="محتوى مادة Java"><div class="side-head"><strong>محتوى مادة Java</strong></div>'
  +sidebarLink('الوحدات الدراسية',javaCourse,'▤',route===javaCourse,null,'الوحدات')
  +courseUnits.map(unit=>{
    const selected=unit.chapters.some(n=>route===chapter(n));
    return '<details name="sidebar-units"'+(selected?' open':'')+'><summary><span>'+unit.title+'</span><bdi lang="en" dir="ltr">'+escape(unit.en)+'</bdi></summary>'+unit.chapters.map(n=>sidebarLink(chapterNames[n-1][0],chapter(n),String(n).padStart(2,'0'),route===chapter(n),n)).join('')+'</details>';
  }).join('')
  +sidebarLink('المختبرات','/labs/','⌘',route.startsWith('/labs/'),null,'المختبرات')
  +sidebarLink('مصطلحات الاختبار','/keywords/','EN',route==='/keywords/',null,'مصطلحات')+'</nav>':'';
 const workspace=inCourse?'<div class="workspace"><span class="active">◫ '+escape(tab||'Course.java')+'</span><a class="path" href="/courses/">/ courses</a><a class="path" href="'+javaCourse+'">/ java</a><span class="status">Java Fundamentals</span></div>':'';
 const search='<button class="ghost" type="button" data-search dir="rtl" aria-label="بحث"><span class="search-symbol" aria-hidden="true">⌕</span><span>بحث</span><kbd class="search-key" dir="ltr">Ctrl K</kbd></button>';
 const aside='<aside class="side" id="sidebar"><div class="sidebar-inner">'+brand+'<button class="ghost sidebar-toggle" type="button" data-sidebar-toggle aria-expanded="true" aria-label="طي القائمة" title="طي القائمة">'+iconSvg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>')+'</button><nav aria-label="أقسام المنصة">'+nav+'</nav><a class="bh-indicator" href="/system-health/" data-backend-indicator data-state="connecting"'+(route==='/system-health/'?' aria-current="page"':'')+'><span class="bh-dot" aria-hidden="true"></span><span class="bh-indicator-label"><strong data-en="System Health">حالة النظام</strong><span data-backend-label data-en="Checking">جارٍ الفحص</span></span></a><a class="bh-indicator bh-database-indicator" href="/system-health/#database-status" data-database-indicator data-state="checking"><span class="bh-dot" aria-hidden="true"></span><span class="bh-indicator-label"><strong data-en="Database">قاعدة البيانات</strong><span data-database-label data-en="Checking">جارٍ الفحص</span></span></a><div class="nav-search">'+search+'</div><button type="button" class="ghost language-switch" data-language-toggle lang="en">English</button>'+explorer+'</div></aside>';
 return '<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#141519"><title>'+escape(title)+' | Masar EDU</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/learning.css">'+(route==='/account/'?'<link rel="stylesheet" href="/account.css">':'')+'<script defer src="/catalog.js"></script><script defer src="/language.js"></script><link rel="stylesheet" href="/backend-health.css"><script defer src="/backend-client.js"></script><script defer src="/backend-health.js"></script><script defer src="/analytics-events.js"></script><script defer src="/review-store.js"></script><script defer src="/auth-client.js"></script><script defer src="/learning-sync-engine.js"></script><script defer src="/learning-progress-adapter.js"></script><script defer src="/app.js"></script><script defer src="/account-ui.js"></script>'+(route==='/account/'?'<script defer src="/learning-sync-ui.js"></script>':'')+'<script defer src="/study-time.js"></script><script defer src="/releases.js"></script>'+(route==='/'?'<script defer src="/welcome.js"></script><script defer src="/dashboard.js"></script>':'')+(/^\/chapters\/[1-7]\/$/.test(route)?'<link rel="stylesheet" href="/lesson-workspace.css"><script defer src="/lesson-workspace.js"></script>':'')+(route==='/review/'?'<link rel="stylesheet" href="/review.css"><link rel="stylesheet" href="/advanced-exam.css"><script defer src="/advanced-exam-engine.js"></script><script defer src="/question-ui.js"></script><script defer src="/review-questions.js"></script><script defer src="/review.js"></script>':'')+(route==='/studio/'?'<link rel="stylesheet" href="/studio-vendor/codemirror.css"><link rel="stylesheet" href="/studio.css"><link rel="stylesheet" href="/visual-lab.css"><script defer src="/studio-vendor/codemirror.js"></script>'+['xml','javascript','css','htmlmixed','clike','python','sql','go','php','matchbrackets','closebrackets','searchcursor','dialog','search','show-hint','anyword-hint'].map(n=>'<script defer src="/studio-vendor/'+n+'.js"></script>').join('')+'<script defer src="/studio-languages.js"></script><script defer src="/visual-lab.js"></script><script defer src="/studio.js"></script>':'')+(route==='/notebook/'?'<link rel="stylesheet" href="/notebook.css"><script defer src="/notebook.js"></script>':'')+(route===trapRoute?'<link rel="stylesheet" href="/traps.css"><script defer src="/traps-data.js"></script><script defer src="/traps.js"></script>':'')+(route==='/'||route==='/progress/'||route==='/learn/'||route==='/planner/'?'<script defer src="/planner-engine.js"></script>':'')+(route==='/planner/'?'<link rel="stylesheet" href="/planner.css"><script defer src="/adaptive-engine.js"></script><script defer src="/analytics-meta.js"></script><script defer src="/analytics-engine.js"></script><script defer src="/advanced-exam-engine.js"></script><script defer src="/advanced-exam-data.js"></script><script defer src="/coding-data.js"></script><script defer src="/planner-ui.js"></script>':'')+(route==='/progress/'||route==='/'?'<link rel="stylesheet" href="/analytics.css"><script defer src="/analytics-meta.js"></script><script defer src="/adaptive-engine.js"></script><script defer src="/analytics-engine.js"></script><script defer src="/advanced-exam-engine.js"></script><script defer src="/analytics.js"></script>':'')+(route==='/learn/'?'<link rel="stylesheet" href="/analytics.css"><link rel="stylesheet" href="/advanced-exam.css"><link rel="stylesheet" href="/coding.css"><link rel="stylesheet" href="/visual-lab.css"><link rel="stylesheet" href="/adaptive.css"><script defer src="/adaptive-engine.js"></script><script defer src="/analytics-meta.js"></script><script defer src="/analytics-engine.js"></script><script defer src="/advanced-exam-engine.js"></script><script defer src="/advanced-exam-data.js"></script><script defer src="/coding-data.js"></script><script defer src="/coding-ui.js"></script><script defer src="/question-ui.js"></script><script defer src="/visual-lab.js"></script><script defer src="/adaptive-ui.js"></script>':'')+(route==='/progress/'?'<script defer src="/traps-progress.js"></script>':'')+(inExams?'<link rel="stylesheet" href="/exam-center.css"><script defer src="/exam-center.js"></script>':'')+(examApp?'<link rel="stylesheet" href="/advanced-exam.css"><link rel="stylesheet" href="/visual-lab.css"><script defer src="/advanced-exam-engine.js"></script><script defer src="/advanced-exam-data.js"></script><script defer src="/coding-data.js"></script><script defer src="/coding-ui.js"></script><link rel="stylesheet" href="/coding.css"><script defer src="/question-ui.js"></script><script defer src="/visual-lab.js"></script><script defer src="/analytics-meta.js"></script><script defer src="/adaptive-engine.js"></script><script defer src="/planner-engine.js"></script><script defer src="/analytics-engine.js"></script><script defer src="/advanced-exam.js"></script>':'')+(route.startsWith('/labs/')&&route!=='/labs/'?'<link rel="stylesheet" href="/visual-lab.css"><script defer src="/lab-app.js"></script><script defer src="/visual-lab.js"></script><script defer src="/guided-lab.js"></script>':'')+'</head><body class="approved'+(inCourse?' has-course':' platform')+'">'
 +'<div class="layout approved-layout">'+aside+'<div class="approved-main">'+workspace+'<main id="main">'+(inExams?examTabs(route):'')+body+'</main><footer class="signature" dir="rtl">صُمّمت هذه المنصّة من قبل ريان أبو جلود.</footer></div></div>'
 +'<dialog id="search-dialog" dir="rtl"><div class="dialog-top"><h2>البحث في المنصة</h2><form method="dialog"><button class="ghost">إغلاق</button></form></div><input type="search" id="search-input" placeholder="اسم مادة أو فصل أو مختبر" aria-label="عبارة البحث"><div id="search-results"></div></dialog></body></html>';
}
function write(route, html) {
 const dir = path.join(root,route);
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'index.html'), html);
}
const crumb = name => '<nav class="crumb" aria-label="مسار الصفحة"><a href="/courses/">المواد</a><span>/</span><a href="'+javaCourse+'">Java</a><span>/</span><b>'+name+'</b></nav>';
const read = (title,tag,intro,body,course=true) => (course?crumb(title):'')+'<article class="read">'+(tag?'<span class="overline" dir="ltr">'+tag+'</span>':'')+'<h1>'+title+'</h1>'+(intro?'<p class="lead">'+intro+'</p>':'')+body+'</article>';
const cards = items => '<div class="cards">'+items.map(({label,title,description,url,n,labNumber})=>'<a class="card" href="'+url+'"><span class="tag" dir="ltr"'+(n?' data-completion-tag="'+n+'"':labNumber?' data-lab-tag="'+labNumber+'"':'')+'>'+label+'</span><strong>'+title+'</strong><small>'+description+'</small></a>').join('')+'</div>';
const labCards = labNames.map((title,i)=>({title,description:'تطبيق عملي على مفاهيم المادة',label:'LAB '+String(i+1).padStart(2,'0'),url:lab(i+1),labNumber:i+1}));
const bar = '<div class="progress-track" data-meter role="progressbar" aria-label="نسبة إنجاز مادة Java" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><bdi class="progress-value" data-percent>0%</bdi>';
const progress = '<div class="course-progress" dir="rtl"><strong>نسبة الإنجاز</strong><div class="progress-line">'+bar+'</div></div>';
const resumeSection = '<section class="resume-card" dir="rtl" aria-labelledby="resume-title"><div class="resume-content"><span class="resume-kicker" data-last-course>مادتك الأولى</span><h2 id="resume-title" data-last-lesson>أساسيات البرمجة بلغة Java</h2><p data-last-detail>لا تترك حالك للآخر... بلّش خطوة اليوم.</p><div class="progress-line">'+bar+'</div></div><div class="resume-actions"><a class="button" data-resume="dashboard" href="'+javaCourse+'">بلّش من هون</a></div></section>';
const currentCourses = '<section class="current-courses" dir="rtl"><div class="sectionhead"><h2>الدورات الحالية</h2></div><article class="current-card" data-current-course hidden><span class="subject-icon" aria-hidden="true" dir="ltr">{ }</span><div><strong>'+subjects[0].title+'</strong><div class="progress-line">'+bar+'</div><a class="button alt" href="'+javaCourse+'">عرض محتوى المادة</a></div></article><p class="empty-courses" data-empty-courses>ستظهر هنا الدورات التي تسجّل فيها.</p></section>';
const stats = '<dl class="learning-stats" dir="rtl" aria-label="إحصاءات التعلّم"><div><dt data-en="Courses started">المواد التي بدأتها</dt><dd data-enrolled>0</dd></div><div><dt>الدروس المكتملة</dt><dd data-lessons>0</dd></div><div><dt data-en="Device study time">وقت التعلّم على هذا الجهاز</dt><dd data-study-time>0 د</dd></div></dl>';
function unitCard(unit,index) {
 const range = 'Ch '+unit.chapters[0]+'–'+unit.chapters.at(-1);
 const lessons = unit.chapters.map(n=>'<li><a href="'+chapter(n)+'"><bdi class="chapter-number">'+String(n).padStart(2,'0')+'</bdi>'
  +'<span class="chapter-name"><strong>'+chapterNames[n-1][0]+'</strong><bdi lang="en" dir="ltr">'+escape(shortChapterNames[n-1])+'</bdi><small>'+chapterDescriptions[n-1]+'</small></span>'
  +'<span class="chapter-meta"><time datetime="PT'+chapterMinutes[n-1]+'M">'+chapterMinutes[n-1]+' <span>دقيقة</span></time><span data-chapter-status="'+n+'">لم يبدأ</span></span></a></li>').join('');
 return '<details class="course-unit" name="course-units"'+(index===0?' open':'')+'><summary><span class="unit-toggle-icon" aria-hidden="true"></span>'
  +'<span class="unit-title"><span class="unit-number"><span>الوحدة</span> '+(index+1)+'</span><strong>'+unit.title+'</strong><bdi lang="en" dir="ltr">'+escape(unit.en)+'</bdi></span>'
  +'<bdi class="unit-range" lang="en" dir="ltr">'+range+'</bdi></summary><ol>'+lessons+'</ol></details>';
}
const unitList = '<section class="unit-list" aria-labelledby="units-title"><h2 id="units-title">الوحدات الدراسية</h2><p>اختر وحدة لعرض فصولها ومتابعة المكان الذي وصلت إليه.</p>'+courseUnits.map(unitCard).join('')+'</section>';
const duration = subject => subject.minutes
 ? '<span class="course-duration"><time datetime="PT'+subject.minutes+'M">'+(subject.minutes/60)+' <span>ساعات تعليمية تقريبًا</span></time></span>'
 : '';
const applications = '<section class="course-applications"><h2>التطبيق والمراجعة</h2><div class="actions"><a class="button alt" href="/labs/">مختبرات Java</a><a class="button alt" href="/keywords/">مصطلحات الاختبار</a><a class="button alt" href="/exam/" data-en="Exam Center">مركز الامتحانات</a></div></section>';
const subjectCards = '<div class="subject-cards" dir="rtl">'+subjects.map(subject=>{
 const content='<div class="subject-head"><span class="subject-icon" aria-hidden="true" dir="ltr">'+subject.symbol+'</span><span class="availability">'+(subject.url?'متاحة الآن':'قريبًا')+'</span></div><h3>'+subject.title+'</h3><span class="subject-en" lang="en" dir="ltr">'+subject.english+'</span><p>'+subject.description+'</p>'+duration(subject)+(subject.url?'<span class="subject-cta">افهمها صح</span>':'');
 return subject.url?'<a class="subject-card available" href="'+subject.url+'">'+content+'</a>':'<article class="subject-card upcoming">'+content+'</article>';
}).join('')+'</div>';

const welcomeExample = [
 'public class MasarEDU {',
 '    public static void main(String[] args) {',
 '        String course = "Java Fundamentals";',
 '        int labs = '+labNames.length+';',
 '        System.out.println("Hello, Masar EDU!");',
 '        System.out.println(course + " | Labs: " + labs);',
 '        System.out.println("Interactive labs + exam practice");',
 '    }',
 '}'
];
const welcome = '<section class="welcome-panel codebox" data-welcome-terminal aria-label="معاينة شيفرة الترحيب"><header><div class="terminal-title" dir="ltr"><span class="traffic" aria-hidden="true"><i></i><i></i><i></i></span><b>MasarEDU.java</b></div><button type="button" class="button alt" data-welcome-run dir="rtl"><span aria-hidden="true">▶</span> تشغيل المعاينة</button></header><pre dir="ltr" tabindex="0" aria-label="Java code"><code>'+welcomeExample.map(line=>'<span class="code-line">'+tokens(line)+'</span>').join('')+'</code></pre><div class="welcome-output"><pre dir="auto" data-welcome-output role="status" aria-live="polite">اضغط «تشغيل المعاينة» لعرض الناتج.</pre></div></section>';
const homeHero = '<header class="dashboard-hero"><div class="dashboard-intro">'
 +'<h1>اعرف وين تدرس، <span>وبلّش صح.</span></h1>'
 +'<p>ادرس بفهم، مو بحفظ وتوتر.</p>'
 +'<div class="actions"><a class="button" href="/courses/">بلّش من هون</a>'
 +'<a class="button alt" href="#resume-title">كمّل طريقك</a></div></div>'+welcome+'</header>';
const homePractice = '<section class="dashboard-practice" aria-labelledby="dashboard-practice-title">'
 +'<h2 id="dashboard-practice-title">التطبيق والمراجعة</h2>'
 +'<p>تدرّب بإيدك لتتأكد إنك فاهم صح.</p>'
 +'<div class="actions"><a class="button alt" href="/labs/">مختبرات Java</a>'
 +'<a class="button alt" href="/exam/"><span data-en="Exam Center">مركز الامتحانات</span> <bdi data-review-due></bdi></a></div></section>';
const features = [
 {badge:'Ch 1 – Ch 7',color:'summary',url:'/chapters/',title:'الزبدة وأفخاخ الامتحانات',description:'شرح مرتب ومقسم لكل السلايدات مع الجداول والأكواد، وتنبيهات على التركات اللي بتيجي بالامتحان عشان ما توقع فيها.',en:'Chapter summaries & exam traps',enDescription:'Slide-by-slide explanations, tables, code and tips for spotting common exam traps.'},
 {badge:(bank.length+advancedQuestions.length)+' سؤالًا',color:'questions',url:javaBank,title:'بنك أسئلة لكل المستويات',description:'بتتدرّب على '+(bank.length+advancedQuestions.length)+' سؤال من كل الفصول، منها أسئلة لتتبّع الكود. بتحل وبيطلعلك التصحيح فوراً مع شرح ليش هاد الجواب صح.',en:'Question bank for every level',enDescription:'Practice '+bank.length+' questions across all chapters, including code tracing. Get immediate feedback and explanations.'},
 {badge:'Lab 1 – Lab '+labNames.length,color:'labs',url:'/labs/',title:'التيرمنال ومصحح اللابات',description:'محرر جافا تفاعلي بدعم Scanner و if و switch؛ اكتب كودك وبيقيّم حلك فوراً من 0% لـ 100%.',en:'Terminal & lab grader',enDescription:'Write Java with Scanner, if and switch in the interactive editor and get a score from 0% to 100%.'},
 {badge:'تواصل مباشر',color:'contact',url:'/about/#contact',title:'اسألني مباشرة',description:'عندك سؤال أو علقت بكود؟ تواصل معي مباشرة على واتساب للاستفسارات والمتابعة أول بأول.',en:'Ask me directly',enDescription:'Have a question or stuck on some code? Message me on WhatsApp for help and follow-up.'}
];
const featureCards = '<section class="home-features" aria-labelledby="features-title"><h2 id="features-title">مميزات المنصة</h2><div class="feature-grid">'
 +features.map(f=>'<a class="feature-card" href="'+f.url+'"><bdi class="feature-badge feature-'+f.color+'">'+escape(f.badge)+'</bdi><h3 data-en="'+escape(f.en)+'">'+escape(f.title)+'</h3><p data-en="'+escape(f.enDescription)+'">'+escape(f.description)+'</p></a>').join('')+'</div></section>';
const dashboardStats = '<dl class="learning-stats dashboard-stats" aria-label="إحصاءات التعلّم"><div><dt data-en="Chapters completed">الفصول المكتملة</dt><dd><bdi><span data-lessons>0</span> / 7</bdi></dd></div><div><dt data-en="Labs passed">المختبرات المجتازة</dt><dd><bdi><span data-dashboard-labs>0</span> / 8</bdi></dd></div><div><dt data-en="Device study time">وقت التعلّم على هذا الجهاز</dt><dd data-study-time>0 د</dd></div></dl>';
const dashboardActivity = '<section class="dashboard-activity" aria-labelledby="activity-title"><div class="dashboard-sectionhead"><h2 id="activity-title" data-en="Study activity">نشاط الدراسة</h2><span data-en="Last 7 days">آخر 7 أيام</span></div><p class="activity-total" data-week-total>0 د</p><div class="activity-chart" data-week-chart role="group" aria-label="نشاط آخر سبعة أيام"></div><p class="dashboard-muted" data-week-note>يبدأ تسجيل النشاط اليومي من هذه النسخة.</p></section>';
const dashboardNext = '<section class="dashboard-next" aria-labelledby="next-title"><div class="dashboard-sectionhead"><h2 id="next-title" data-en="Up next">خطوتك التالية</h2></div><div class="next-list" data-next-list></div></section>';
const dashboardCourses = '<section class="dashboard-courses" aria-labelledby="courses-title"><div class="dashboard-sectionhead"><h2 id="courses-title" data-en="Your courses">موادك الدراسية</h2><a href="/courses/" data-en="View all">عرض الكل</a></div><div class="dashboard-course-list">'+subjects.map((subject,i)=>{
 const icon = i===0?navIcons['/labs/']:i===1?'<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/>':'<path d="m12 2 9 5v10l-9 5-9-5V7l9-5zm0 10 9-5m-9 5L3 7m9 5v10"/>';
 const details='<span class="dashboard-course-icon">'+iconSvg(icon)+'</span><span class="dashboard-course-name"><strong data-en="'+escape(subject.english)+'">'+subject.title+'</strong><small '+(i===0?'data-en="7 chapters · 8 labs"':'data-en="Coming soon"')+'>'+(i===0?'7 فصول · 8 مختبرات':'قريبًا')+'</small></span>';
 return subject.url?'<a class="dashboard-course-row" href="'+subject.url+'">'+details+'<bdi data-percent>0%</bdi>'+iconSvg('<path d="m9 18 6-6-6-6"/>')+'</a>':'<div class="dashboard-course-row upcoming">'+details+iconSvg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')+'</div>';
}).join('')+'</div></section>';
const home = '<div class="dashboard dashboard-v2" dir="rtl">'+homeHero+'<section class="dashboard-overview" aria-labelledby="overview-title"><div class="dashboard-sectionhead"><h2 id="overview-title" data-en="Your learning workspace">مساحة دراستك</h2><a href="/progress/" data-en="My progress">تقدّمي</a></div>'+dashboardStats+'<div id="analytics-summary"></div></section>'+resumeSection+'<div class="dashboard-lower">'+dashboardActivity+dashboardNext+'</div>'+dashboardCourses+homePractice+featureCards+'</div>';
write('/',shell('/','الرئيسية',home));
write('/courses/',shell('/courses/','المواد الدراسية',read('المواد الدراسية','COURSES','كل اللي بتحتاجه بالمادة بمكان واحد مرتب.',subjectCards,false)));

const about = '<div class="about-grid" dir="rtl"><section class="about-panel"><h2>ماذا تقدّم منصة Masar EDU؟</h2><ul><li><strong>شرح وملخّصات</strong> بالعربية مع المصطلحات التقنية باللغة الإنجليزية.</li><li><strong>مختبرات مواد البرمجة</strong> تتضمّن محرّرًا للتجربة، وتصحيح لحالات مختلفة، وحل نموذجي.</li><li><strong>تدريب للاختبار</strong> بأسئلة باللغة الإنجليزية وتلميحات لفهم المطلوب وتفسير بعد الإجابة.</li><li><strong>تقدّمك</strong> يعرض الفصول المكتملة ويتيح العودة إلى آخر درس أو مختبر.</li></ul></section><section class="about-panel contact-panel" id="contact"><h2>تواصل مع ريان</h2><p>للاستفسار عن المادة أو المختبرات، أو لإرسال ملاحظات حول المنصة، افتح محادثة عبر واتساب.</p><div class="contact-number"><span>رقم التواصل</span><bdi dir="ltr">0795053014</bdi></div><a class="button whatsapp" href="https://wa.me/962795053014" target="_blank" rel="noopener noreferrer">فتح محادثة واتساب</a></section></div><h2>المواد المتاحة والقادمة</h2>'+subjectCards;
write('/about/',shell('/about/','حول المنصة',read('حول منصة Masar EDU','ABOUT','Masar EDU منصة لمواد كلية تكنولوجيا المعلومات. بدأنا بمادة أساسيات البرمجة بلغة Java، وستُضاف المواد الأخرى على مراحل.',about,false)));
const overview=read(subjects[0].title,'JAVA','طريقك المرتب للفهم بدل الضياع.',
 '<p class="course-estimate">'+duration(subjects[0])+'<small>تقدير لوقت قراءة الفصول والتطبيق العملي.</small></p><div class="course-overview-progress">'+progress+'<a class="button" data-resume="course" href="'+chapter(1)+'">التسجيل وبدء التعلّم</a></div>'
 +'<a class="button alt" href="/chapters/">ملخّصات الفصول</a>'+unitList+applications);
write(javaCourse,shell(javaCourse,subjects[0].title,overview,'Course.java'));
write('/chapters/',shell('/chapters/','الوحدات الدراسية',read('الوحدات الدراسية','JAVA','ملخصات زبدة... بتوصلك للفكرة بسرعة.',unitList+applications),'Chapters.java'));
write('/labs/',shell('/labs/','مختبرات Java',read('مختبرات Java','LABS','تعلم صح... خطوة بخطوة بدون تعقيد.',cards(labCards)),'Labs.java'));
const labForChapter=[[1],[2],[3],[4],[5],[6,7],[8]];
const workedExamplesTitle='شرح موسّع وأمثلة محلولة';
const lessonTraps = [
 ['لا تخلط بين javac و JVM: المترجم ينتج bytecode، والآلة الافتراضية تنفّذه.','javac produces bytecode; the JVM executes it.'],
 ['اسم المتغير لا يبدأ برقم، ولا يجوز أن يكون كلمة محجوزة مثل class.','An identifier cannot start with a digit or be a reserved word such as class.'],
 ['حتى لو خزّنت 17 / 5 في double، تُجرى القسمة الصحيحة أولًا ويصبح الناتج 3.0.','Even when assigned to double, 17 / 5 is evaluated as integer division first, producing 3.0.'],
 ['بعد nextInt() قد يبقى فاصل السطر؛ استهلكه قبل قراءة سطر جديد إذا كان هذا هو المطلوب.','After nextInt(), a line separator may remain; consume it before reading a new line when needed.'],
 ['انتبه للحدود: mark > 50 لا يشمل 50، بينما mark >= 50 يشمله.','Watch the boundary: mark > 50 excludes 50; mark >= 50 includes it.'],
 ['تُنفّذ do-while الجسم مرة على الأقل، حتى لو كان الشرط خاطئًا منذ البداية.','A do-while body executes at least once, even when its condition is initially false.'],
 ['اختلاف نوع الإرجاع وحده لا يكفي لعمل overloading للدوال.','Changing only the return type does not create a valid method overload.']
];
const lessonLabel=(ar,en)=>'<span data-en="'+escape(en)+'">'+escape(ar)+'</span>';
const lessonButton=(attr,ar,en)=>'<button type="button" class="button alt lesson-button" '+attr+'>'+lessonLabel(ar,en)+'</button>';
chapterNames.forEach(([title,en],i)=>{
 const n=i+1;
 const blocks=guide.filter(page=>page.title.startsWith('الفصل '+n+' —'));
 const sections=blocks.map(({title},j)=>{const heading=title.split(' — ')[1];return {heading,id:heading===workedExamplesTitle?'worked-examples':'lesson-section-'+(j+1)};});
 const content=blocks.map(({body},j)=>'<section class="reading-panel lesson-section" id="'+sections[j].id+'"><h2>'+fmt(sections[j].heading)+'</h2>'+readBody(body)+'</section>').join('');
 const links=labForChapter[i].map(number=>'<a class="button alt" href="'+lab(number)+'">مختبر '+number+'</a>').join('');
 const footer='<nav class="pagination lesson-pagination" aria-label="إجراءات الفصل">'+(n>1?'<a class="button alt" href="'+chapter(n-1)+'">'+lessonLabel('الفصل السابق','Previous chapter')+'</a>':'')+'<button class="button" data-mark="'+n+'">علّم الفصل كمكتمل</button>'+links+(n<7?'<a class="button alt" href="'+chapter(n+1)+'">الفصل التالي</a>':'<a class="button alt" href="/exam/java/practice/">اختبار تدريبي</a>')+'</nav>';
 const unit=courseUnits.find(item=>item.chapters.includes(n));
 const intro='<bdi lang="en" dir="ltr">'+escape(unit.en)+' / '+escape(shortChapterNames[n-1])+'</bdi> · <time datetime="PT'+chapterMinutes[n-1]+'M">'+chapterMinutes[n-1]+' <span>دقيقة</span></time>';
 const q=bank.find(q=>q.chapter===n&&Array.isArray(q.choices)&&q.choices.includes(q.answer)&&!q.code);
 if(!q) throw Error('Missing quick check for chapter '+n);
 const check='<section id="lesson-check" class="lesson-check" data-lesson-check data-review-id="bank:'+escape(q.id)+'" data-correct="'+q.choices.indexOf(q.answer)+'"><h2>'+lessonLabel('اختبر فهمك','Quick check')+'</h2><p class="lesson-hint">'+lessonLabel('سؤال من بنك المادة · لا يؤثر على نتيجة الاختبار.','From the course question bank · does not affect exam scores.')+'</p><fieldset dir="ltr" lang="en"><legend>'+escape(q.prompt)+'</legend>'+q.choices.map((choice,k)=>'<label class="lesson-option"><input type="radio" name="lesson-answer" value="'+k+'"><span>'+escape(choice)+'</span></label>').join('')+'</fieldset><button type="button" class="button alt" data-check-answer>'+lessonLabel('تحقّق من الإجابة','Check answer')+'</button><p class="lesson-feedback" data-lesson-feedback role="status" hidden></p><p data-lesson-explanation lang="ar" dir="rtl" hidden>'+fmt(q.explanation)+'</p></section>';
 const trap='<aside class="lesson-trap"><strong>'+lessonLabel('انتبه في الامتحان','Exam trap')+'</strong><p>'+lessonLabel(...lessonTraps[i])+'</p></aside>';
 const notes='<section id="lesson-notes" class="lesson-notes"><h2>'+lessonLabel('ملاحظاتي','My notes')+'</h2><p class="lesson-hint">'+lessonLabel('ملاحظات خاصة بهذا الفصل، تُحفظ في هذا المتصفح.','Private to this chapter, stored in this browser.')+'</p><label for="lesson-note">'+lessonLabel('ملاحظتك','Your note')+'</label><textarea id="lesson-note" data-lesson-note rows="5" maxlength="10000" dir="auto"></textarea><div class="lesson-actions">'+lessonButton('data-save-note','حفظ الملاحظة','Save note')+'<span data-note-status role="status"></span></div></section>';
 const chapterNav='<nav class="lesson-chapters" aria-label="Java chapters">'+chapterNames.map(([ar,english],j)=>'<a href="'+chapter(j+1)+'"'+(j===i?' aria-current="page"':'')+'><span data-completion="'+(j+1)+'">'+String(j+1).padStart(2,'0')+'</span>'+lessonLabel(ar,english)+'</a>').join('')+'</nav>';
 const outline='<aside class="lesson-rail"><div class="lesson-rail-inner"><h2>'+lessonLabel('محتوى المادة','Course content')+'</h2>'+chapterNav+'<div class="lesson-rail-progress"><small>'+lessonLabel('إنجاز المادة','Course progress')+'</small><div class="progress-line">'+bar+'</div></div><h2>'+lessonLabel('في هذا الفصل','On this page')+'</h2><nav class="lesson-outline" aria-label="Lesson sections">'+sections.map(({heading,id})=>'<a href="#'+id+'" lang="ar" dir="rtl">'+fmt(heading)+'</a>').join('')+(n===7?'<a href="#methods-lab">مختبر الدوال التفاعلي</a>':'')+'<a href="#lesson-check">'+lessonLabel('اختبر فهمك','Quick check')+'</a><a href="#lesson-notes">'+lessonLabel('ملاحظاتي','My notes')+'</a></nav><h2>'+lessonLabel('الفصول المحفوظة','Saved chapters')+'</h2><div data-saved-lessons></div></div></aside>';
 const toolbar='<div class="lesson-actions lesson-toolbar">'+lessonButton('data-bookmark aria-pressed="false"','حفظ الفصل','Bookmark chapter')+lessonButton('data-lesson-resume hidden','متابعة آخر موضع','Resume reading')+'<span data-bookmark-status role="status"></span></div>';
 const main='<div class="lesson-workspace" data-lesson="'+n+'"><div class="lesson-main">'+toolbar+'<div class="lesson-content" lang="ar" dir="rtl">'+content+(n===7?'<section id="methods-lab" class="reading-panel lesson-section"><h2>مختبر الدوال التفاعلي</h2><p>نماذج تعليمية محلية، وليست تشغيلًا فعليًا لكود Java.</p><div data-methods-lab></div><a class="button alt" href="/exam/java/coding/?analyticsChapter=7">تحديات الفصل السابع</a><link rel="stylesheet" href="/methods-lab.css"><script defer src="/methods-lab.js"></script></section>':'')+'</div>'+trap+check+notes+footer+'</div>'+outline+'</div>';
 write(chapter(n),shell(chapter(n),title,read(title,'CHAPTER '+String(n).padStart(2,'0'),intro,main),'Chapter'+n+'.java'));
});

const labs = require('./content/labs.json');
const exercises = require('./content/exercises.json');
function labWorkspace(exercise) {
 const {n,task,hint,starter,initial,model,why,cases}=exercise;
 const data=JSON.stringify(cases).replace(/</g,'\\u003c');
 return '<section class="lab-exercise"><h2>تطبيق عملي</h2><p class="question" dir="ltr" lang="en">'+escape(task)+'</p><details><summary>مصطلحات السؤال بالعربية</summary><p>'+fmt(hint)+'</p></details>'
 +'<div class="lab-workspace" data-java-lab="'+n+'"'+(n===8?' data-required-method="toFahrenheit"':'')+'><div class="editor-head" dir="ltr"><b>Main.java</b><span>JAVA LAB</span></div>'
 +'<label class="sr-only" for="java-source">شيفرة Java</label><textarea id="java-source" dir="ltr" lang="en" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="16000" rows="12">'+escape(starter)+'</textarea>'
 +'<div class="lab-controls"><div class="actions"><button class="button" type="button" data-execute="run">جرّب حلك</button><button class="button alt" type="button" data-execute="grade">تصحيح الشيفرة</button><button class="ghost" type="button" data-solution aria-expanded="false" aria-controls="java-solution">حل نموذجي</button></div><p>يستخدم التشغيل مدخلاتك. وعند التصحيح تُختبَر شيفرتك في عدة حالات.</p></div>'
 +'<div class="lab-console"><div><div class="lab-console-heading"><label for="java-input" dir="ltr">Terminal input</label></div><textarea id="java-input" dir="ltr" rows="3" maxlength="4000" spellcheck="false" placeholder="اكتب المدخلات التي يتطلّبها البرنامج هنا">'+escape(initial)+'</textarea></div><div><div class="lab-console-heading"><strong dir="ltr">Terminal output</strong><button class="ghost" type="button" data-clear-terminal aria-controls="java-output java-report">مسح التيرمنل</button></div><pre id="java-output" dir="auto" role="status" aria-live="polite">يظهر الناتج هنا بعد التشغيل.</pre><span class="sr-only" role="status" data-terminal-status></span></div></div>'
 +'<div id="java-report" hidden></div></div><script id="lab-cases" type="application/json">'+data+'</script>'
 +'<p class="runner-scope">التشغيل داخل المتصفح يدعم أساسيات Java المستخدمة في هذه التمارين، ومنها الطباعة وScanner والشروط والحلقات والدوال static.</p>'
 +'<details id="java-solution"><summary>الحل النموذجي وشرح الفكرة</summary><p>'+escape(why)+'</p>'+editor(model)+'</details></section>';
}
labs.forEach(({n,parent,description,tasks,code})=>{
 const exercise=exercises.find(item=>item.n===n);
 if(!exercise) throw new Error('Missing exercise '+n);
 const content=labWorkspace(exercise)+'<section class="reading-panel"><h2>مهام المختبر</h2><ul>'+tasks.map(t=>'<li>'+fmt(t)+'</li>').join('')+'</ul><details><summary>مثال إضافي من المختبر</summary>'+editor(code,'Lab'+n+'.java')+'</details></section><nav class="pagination"><a class="button alt" href="'+chapter(parent)+'">راجع شرح الفصل</a>'+(n<8?'<a class="button alt" href="'+lab(n+1)+'">المختبر التالي</a>':'')+'</nav>';
 write(lab(n),shell(lab(n),labNames[n-1],read(labNames[n-1],'LAB '+String(n).padStart(2,'0'),description,content),'Lab'+n+'.java'));
});
const questionData=require('./content/quiz.json');
const questions=questionData.map(([prompt,choices,correct,hint,explanation],i)=>'<fieldset data-question data-review-id="practice:'+(i+1)+'" data-correct="'+correct+'"><legend lang="en">'+(i+1)+'. '+escape(prompt)+'</legend>'+choices.map((answer,j)=>'<label class="choice" lang="en"><input type="radio" value="'+j+'" name="answer-'+i+'"><span>'+escape(answer)+'</span></label>').join('')+'<details><summary>تلميح بالعربية</summary><p>'+fmt(hint)+'</p></details><div data-feedback data-explanation="'+escape(explanation)+'" hidden></div></fieldset>').join('');
const traceTotal=bank.filter(question=>question.kind==='trace').length;
const bankJSON=JSON.stringify(bank).replace(/</g,'\\u003c');
write('/exam/',shell('/exam/','مركز الامتحانات','<section id="advanced-exam"></section>'));
write(javaBank,shell(javaBank,'بنك أسئلة Java','<section id="advanced-exam"></section>'));
write(javaPractice,shell(javaPractice,'اختبار Java التدريبي',read('اختبار Java التدريبي','','كل خطوة صغيرة هون بتفرّق معك بالامتحان. أجب بالإنجليزية وراجع التفسير بالعربية بعد التصحيح.','<div class="actions"><a class="button alt" href="/exam/" data-en="Back to exams">العودة إلى الامتحانات</a><a class="button alt" href="/keywords/">مصطلحات الاختبار</a></div><form data-quiz>'+questions+'<div class="actions"><button class="button">صحّح الإجابات</button><button class="button alt" type="reset">ابدأ من جديد</button></div><p data-score role="status" tabindex="-1" hidden></p></form>',false)));
write(advancedExam,shell(advancedExam,'مركز الامتحانات','<section id="advanced-exam"></section>'));
write(codingRoute,shell(codingRoute,'التحديات البرمجية','<section id="advanced-exam"></section>'));
fs.writeFileSync(path.join(root,'coding-data.js'),'window.masarCodingQuestions = '+JSON.stringify(codingQuestions.map(({cases,reference,explanation,methodHarness,...q})=>({...q,type:'coding',reviewId:q.id,publicCases:cases.filter(c=>c.public),totalCases:cases.length,directMethod:!!methodHarness})))+';\n');
fs.writeFileSync(path.join(root,'advanced-exam-data.js'),'window.masarAdvancedQuestions = '+JSON.stringify([...bank.map(ExamEngine.fromLegacy),...advancedQuestions])+';\n');
const keywords=guide[0].body;
const start=keywords.findIndex(line=>line.includes('كيف تقرأ'));
const end=keywords.findIndex(line=>line.includes('طريقة مذاكرة'));
write('/keywords/',shell('/keywords/','مصطلحات الاختبار',read('مصطلحات الاختبار','EXAM KEYWORDS','اختصرنا عليك اللف والدوران، وخلّينا الفهم واضح. حدّد الفعل والمفهوم والقيد قبل كتابة الحل.',readBody(keywords.slice(start+1,end))+'<a class="button" href="/exam/java/">فتح بنك أسئلة Java</a>'),'Keywords.md'));

const labProgress='<p data-lab-progress>لم تُنجز أي مختبر بعد.</p>';
write('/planner/',shell('/planner/','المخطط الدراسي','<section id="planner-root"></section>'));
write('/learn/',shell('/learn/','التعلم التكيّفي','<section id="adaptive-root"></section>'));
write('/progress/',shell('/progress/','تحليل الأداء','<section id="analytics-root"></section><details class="analytics-legacy"><summary data-en="Course progress & previous records">تقدم المادة والسجلات السابقة</summary>'+read('تقدّمي','', 'عرض تقدّم الفصول والمختبرات؛ بقية سجلات الأداء محلية في هذا المتصفح.',stats+resumeSection+currentCourses+'<section class="reading-panel"><h2>المختبرات والاختبار</h2>'+labProgress+'<p data-traps-progress></p><p data-last-score>لم تُقدّم الاختبار الشامل بعد.</p><div class="actions"><a class="button alt" href="/labs/">عرض المختبرات</a><a class="button alt" href="/exam/"><span data-en="Exam Center">مركز الامتحانات</span> <bdi data-review-due></bdi></a></div></section>',false)+'</details>'));
write('/account/',shell('/account/','حسابي',read('حسابي','','إدارة حسابك والوصول إلى تقدّمك الدراسي.','<section id="student-account" aria-busy="true"><p data-en="Checking session…">جارٍ التحقق من الجلسة…</p></section><a class="button alt" href="/progress/" data-en="View my progress">عرض تقدّمي</a>',false)));
write('/system-health/',shell('/system-health/','حالة النظام','<section id="backend-health" dir="rtl" aria-label="System Health"></section>'));
write('/settings/',shell('/settings/','الإعدادات',read('الإعدادات','','اضبط طريقة عرض المحتوى الدراسي.','<section class="account-panel"><h2>تفضيلات العرض</h2><label for="site-language">لغة الواجهة</label><select id="site-language" data-language-setting><option value="ar" lang="ar">العربية</option><option value="en" lang="en">English</option></select><p>شروحات الدروس متاحة بالعربية.</p><label for="text-size">حجم النص</label><select id="text-size" data-text-size-setting><option value="normal">عادي</option><option value="large">كبير</option></select><p data-settings-status role="status" hidden></p></section>',false)));
const released = subjects.filter(subject=>subject.url);
const releaseList = released.map(subject=>'<li data-release="'+subject.url+'"><div><span class="release-unread" data-release-unread hidden>غير مقروء</span><h2 data-en="'+escape(subject.english)+'">'+subject.title+'</h2><p>مادة متاحة للدراسة.</p>'+duration(subject)+'</div><a class="button alt" data-release-link href="'+subject.url+'">عرض المادة</a></li>').join('');
write('/notifications/',shell('/notifications/','الإشعارات',read('الإشعارات','','هنا تظهر الإعلانات عند فتح مادة جديدة.','<div class="release-actions"><button type="button" class="button alt" data-release-clear hidden>تحديد الكل كمقروء</button><p role="status" data-release-status hidden></p></div><ul class="release-list">'+releaseList+'</ul>',false)));
const reviewChapters=[1,2,3,4,5,5,6,6,4,7,7,7];
const reviewQuestions=[...traps.map(q=>({...q,code:[q.setup,q.code].filter(Boolean).join('\n\n')})),...bank.map(q=>({...q,id:'bank:'+q.id})),...questionData.map(([prompt,choices,correct,hint,explanation],i)=>({id:'practice:'+(i+1),chapter:reviewChapters[i],kind:'concept',prompt,choices,answer:choices[correct],explanation}))];
for(const base of advancedQuestions){for(const [idx,v] of [base,...(base.variants||[])].entries()){const q={...base,...v};let answer=q.answer,prompt=q.prompt;const code=[q.methods,q.code].filter(Boolean).join('\n\n');if(q.type==='table'){prompt+=' (Row-major, comma-separated values: '+q.columns.join(', ')+')';answer=q.answer.join(',');}if(q.type==='multi'){prompt+=' (Enter the 1-based numbers of all correct options, separated by commas)';answer=q.choices.map((c,i)=>q.answer.includes(c)?i+1:null).filter(i=>i!==null).join(',');}if(q.type==='order'){prompt+=' (Enter 1-based line numbers separated by commas)';answer=q.answer.map(i=>i+1).join(',');}const choice=['mcq','tf','error','compare'].includes(q.type);reviewQuestions.push({id:'advanced:'+base.id+(idx?'-v'+idx:''),chapter:q.chapter,kind:choice?'concept':'trace',prompt,code:[code,q.type==='order'||q.type==='multi'?q.choices.map((c,i)=>(i+1)+'. '+c).join('\n'):''].filter(Boolean).join('\n\n'),input:q.input,choices:choice?q.choices:undefined,answer,explanation:q.explanation,alternatives:q.alternatives,advancedType:q.type,question:{...q,variants:undefined}});}}
for(const q of codingQuestions)reviewQuestions.push({id:q.id,chapter:q.chapter,kind:'coding',prompt:q.prompt,explanation:'',answer:'',title:q.title});
const analyticsConfig=require('./content/analytics-concepts.json');
const analyticsBank=[...bank.map(q=>({id:'bank:'+q.id,chapter:q.chapter,level:ExamEngine.fromLegacy(q).level,kind:'bank',title:q.prompt})),...advancedQuestions.map(q=>({id:'advanced:'+q.id,chapter:q.chapter,level:q.level,kind:'bank',title:q.prompt})),...codingQuestions.map(q=>({id:q.id,chapter:q.chapter,level:q.level,kind:'coding',title:q.title})),...traps.map(q=>({id:q.id,chapter:q.chapter,kind:'trap',title:q.title})),...reviewChapters.map((chapter,i)=>({id:'practice:'+(i+1),chapter,kind:'practice',title:questionData[i][0]})),...labs.map(q=>({id:'lab:'+q.n,chapter:q.parent,kind:'lab',title:q.description}))];
fs.writeFileSync(path.join(root,'analytics-meta.js'),'window.MasarAnalyticsMeta = '+JSON.stringify({...analyticsConfig,bank:analyticsBank,chapters:chapterNames})+';\n');
fs.writeFileSync(path.join(root,'review-questions.js'),'window.masarReviewQuestions = '+JSON.stringify(reviewQuestions)+';\n');
fs.writeFileSync(path.join(root,'traps-data.js'),'window.masarTraps = '+JSON.stringify(traps)+';\n');
write(trapRoute,shell(trapRoute,'أفخاخ الامتحانات','<section id="traps-workspace" dir="rtl"></section>'));
write('/review/',shell('/review/','مراجعة الأخطاء','<section id="review-workspace" dir="rtl"></section>'));
write('/studio/',shell('/studio/','بيئة البرمجة','<section id="masar-studio" dir="ltr"></section>'));
write('/notebook/',shell('/notebook/','دفتر ملاحظاتي','<section id="notebook" class="notebook" dir="rtl"></section>'));
fs.writeFileSync(path.join(root,'catalog.js'),'window.courseCatalog = '+JSON.stringify(catalog)+';\n');
