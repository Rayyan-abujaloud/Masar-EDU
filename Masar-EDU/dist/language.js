'use strict';
const masarLanguageKey = 'masar-interface-language-v1';
function getMasarLanguage() {
  const override = new URLSearchParams(location.search).get('lang');
  if (override === 'en' || override === 'ar') return override;
  try { return localStorage.getItem(masarLanguageKey) === 'en' ? 'en' : 'ar'; }
  catch { return 'ar'; }
}
const masarLanguage = getMasarLanguage();
const englishLabels = new Map(Object.entries({
  'المخطط الدراسي':'Smart Study Planner', 'المخطط':'Planner', 'التعلم التكيّفي':'Adaptive Learning', 'التعلم':'Learning', 'بيئة البرمجة':'Code Studio', 'أفخاخ الامتحانات':'Exam Traps', 'مراجعة الأخطاء':'Mistake Review', 'المراجعة':'Review', 'دفتر ملاحظاتي':'My Notebook', 'الدفتر':'Notebook', 'الرئيسية':'Home', 'المواد الدراسية':'Courses', 'المواد':'Courses',
  'مركز الامتحانات':'Exam Center', 'الامتحانات':'Exams', 'الاختبارات':'Exams', 'تحليل الأداء':'Student analytics', 'تقدّمي':'My progress', 'الإشعارات':'Notifications', 'تنبيهات':'Alerts',
  'حالة النظام':'System Health',
  'حسابي':'Account', 'الإعدادات':'Settings', 'حول المنصة':'About', 'حول':'About',
  'أقسام المنصة':'Main navigation', 'محتوى مادة Java':'Java course navigation',
  'بحث':'Search', 'البحث في المنصة':'Search Masar EDU', 'اسم مادة أو فصل أو مختبر':'Course, chapter, or lab',
  'عبارة البحث':'Search term', 'إغلاق':'Close', 'لا توجد نتائج مطابقة.':'No matching results.',
  'اعرف وين تدرس،':'Find where to study,', 'وبلّش صح.':'and start strong.',
  'ادرس بفهم، مو بحفظ وتوتر.':'Study to understand. Leave stress and rote learning behind.',
  'بلّش من هون':'Start here', 'كمّل طريقك':'Keep learning', 'افهمها صح':'Explore the course',
  'التطبيق والمراجعة':'Practice and review', 'تدرّب بإيدك لتتأكد إنك فاهم صح.':'Try it yourself to check your understanding.',
  'الدورات الحالية':'Current courses', 'الدورات المسجّلة':'Enrolled courses',
  'الدروس المكتملة':'Completed lessons', 'وقت التعلّم':'Study time',
  'إحصاءات التعلّم':'Learning statistics', 'مميزات المنصة':'What Masar EDU offers',
  'ستظهر هنا الدورات التي تسجّل فيها.':'Your enrolled courses will appear here.',
  'عرض محتوى المادة':'View course content', 'عرض المادة':'View course',
  'مادتك الأولى':'Your first course', 'آخر مادة درستها · Java':'Last studied course · Java',
  'آخر موضع دراسي':'Last study activity', 'ابدأ الفصل الأول من مادة Java':'Start the first Java chapter',
  'لا تترك حالك للآخر... بلّش خطوة اليوم.':'Take your first step today.',
  'أساسيات البرمجة بلغة Java':'Java Programming Fundamentals',
  'أساسيات الشبكات':'Networking Fundamentals',
  'البرمجة كائنية التوجّه':'Object-Oriented Programming',
  'مفاهيم الشبكات، عناوين IP، وآلية نقل البيانات.':'Network concepts, IP addresses, and how data is transferred.',
  'الأصناف والكائنات والوراثة وتعدد الأشكال.':'Classes, objects, inheritance, and polymorphism.',
  'من أول برنامج إلى الشروط والحلقات والدوال. 7 فصول و8 مختبرات وأسئلة امتحان باللغة الإنجليزية.':'Seven chapters, eight labs, and English exam questions, from your first program through decisions, loops, and methods.',
  'متاحة الآن':'Available now', 'قريبًا':'Coming soon', 'تواصل مباشر':'Direct support',
  '70 سؤالًا':'70 questions', 'كل اللي بتحتاجه بالمادة بمكان واحد مرتب.':'Find everything for your course in one place.',
  'طريقك المرتب للفهم بدل الضياع.':'Follow a clear path through the course.',
  'الوحدات الدراسية':'Course units', 'الوحدات':'Units', 'الوحدة':'Unit',
  'اختر وحدة لعرض فصولها ومتابعة المكان الذي وصلت إليه.':'Open a unit to see its chapters and your progress.',
  'مقدمة وبنية البرنامج':'Introduction and program structure',
  'العمليات والإدخال والشروط':'Operators, input, and decisions',
  'الحلقات والدوال والكائنات':'Loops, methods, and objects',
  'ملخّصات الفصول':'Chapter summaries', 'ملخصات زبدة... بتوصلك للفكرة بسرعة.':'Quick summaries that get straight to the point.',
  'الأمثلة المحلولة':'Worked examples',
  'نسبة الإنجاز':'Completion', 'نسبة إنجاز مادة Java':'Java course completion',
  'ساعات تعليمية تقريبًا':'estimated study hours', 'تقدير لوقت قراءة الفصول والتطبيق العملي.':'Estimated time for reading and hands-on practice.',
  'دقيقة':'min', 'لم يبدأ':'Not started', 'قيد الدراسة':'In progress', 'مكتمل':'Completed',
  'التسجيل وبدء التعلّم':'Enroll and start', 'متابعة إلى الفصل التالي':'Continue to the next chapter',
  'تحديد الفصل كمكتمل':'Mark chapter complete', 'علّم الفصل كمكتمل':'Mark chapter complete',
  '✓ الفصل مكتمل':'✓ Chapter complete', 'الفصل التالي':'Next chapter', 'راجع شرح الفصل':'Review the chapter',
  'بنك الأسئلة':'Question bank', 'فتح بنك الأسئلة':'Open the question bank',
  'بنك أسئلة Java':'Java question bank', 'فتح بنك Java':'Open the Java bank',
  'فتح بنك أسئلة Java':'Open the Java question bank', 'مصطلحات الاختبار':'Exam vocabulary', 'مصطلحات':'Vocabulary',
  'اختبار Java التدريبي':'Java practice exam', 'الاختبار التدريبي':'Practice exam', 'اختبار تدريبي':'Practice exam',
  'العودة إلى بنك Java':'Back to the Java bank', 'فتح الاختبار':'Open practice exam',
  'تلميح بالعربية':'Arabic hint', 'صحّح الإجابات':'Grade answers', 'ابدأ من جديد':'Reset',
  'إجابة صحيحة.':'Correct.', 'راجع الإجابة.':'Review your answer.',
  'أدخل إجابة أولًا.':'Enter an answer first.', 'الإجابة تحتاج إلى مراجعة.':'Review your answer.',
  'اختر إجابة ليظهر التصحيح.':'Choose an answer to see feedback.',
  'الفصل':'Chapter', 'جميع الفصول':'All chapters', 'نوع السؤال':'Question type', 'جميع الأنواع':'All types',
  'تتبّع الشيفرة':'Code tracing', 'فهم المفاهيم':'Concepts', 'السؤال':'Question',
  'مدخلات المسألة':'Sample input', 'خيارات الإجابة':'Answer choices',
  'تصفّح بنك الأسئلة':'Question bank filters', 'السؤال الحالي':'Current question',
  'اكتب المخرجات بالترتيب، وحافظ على فواصل الأسطر.':'Enter the output in order, keeping the line breaks.',
  'تحقّق من الإجابة':'Check answer', 'خطوة التنفيذ':'Step', 'القيم أو الشرط':'Values or condition',
  'المخرجات حتى هذه الخطوة':'Output so far', 'السؤال السابق':'Previous question', 'السؤال التالي':'Next question',
  'المختبرات':'Labs', 'مختبرات Java':'Java labs', 'عرض المختبرات':'View labs',
  'تعلم صح... خطوة بخطوة بدون تعقيد.':'Learn step by step at your own pace.',
  'تطبيق عملي':'Hands-on exercise', 'تطبيق عملي على مفاهيم المادة':'Practice the course concepts',
  'شيفرة Java':'Java code', 'جرّب حلك':'Try your code', 'تصحيح الشيفرة':'Grade code', 'حل نموذجي':'Model solution',
  'مسح التيرمنل':'Clear terminal',
  'الحل النموذجي وشرح الفكرة':'Model solution and explanation',
  'مصطلحات السؤال بالعربية':'Question vocabulary in Arabic', 'المختبر التالي':'Next lab',
  'مهام المختبر':'Lab tasks', 'مثال إضافي من المختبر':'Additional lab example',
  'يظهر الناتج هنا بعد التشغيل.':'Run your code to see the output here.',
  'اكتب المدخلات التي يتطلّبها البرنامج هنا':'Enter the inputs your program expects',
  'يستخدم التشغيل مدخلاتك. وعند التصحيح تُختبَر شيفرتك في عدة حالات.':'Run uses your input. Grade checks your code against several test cases.',
  'تشغيل المعاينة':'Run preview', 'معاينة شيفرة الترحيب':'Welcome code preview',
  'اضغط «تشغيل المعاينة» لعرض الناتج.':'Select Run preview to see the output.',
  'تواصل مع ريان':'Contact Rayan', 'رقم التواصل':'Phone number', 'فتح محادثة واتساب':'Open WhatsApp',
  'حول منصة Masar EDU':'About Masar EDU', 'المواد المتاحة والقادمة':'Available and upcoming courses',
  'عرض تقدّمي':'View my progress', 'حساب الطالب':'Student account',
  'تفضيلات العرض':'Display preferences', 'لغة الواجهة':'Interface language',
  'شروحات الدروس متاحة بالعربية.':'Course explanations are available in Arabic.',
  'حجم النص':'Text size', 'عادي':'Regular', 'كبير':'Large',
  'تحديد الكل كمقروء':'Mark all as read', 'غير مقروء':'Unread',
  'هنا تظهر الإعلانات عند فتح مادة جديدة.':'See announcements when new courses open.',
  'مادة متاحة للدراسة.':'A course is open for study.',
  'المختبرات والاختبار':'Labs and exams', 'لم تُنجز أي مختبر بعد.':'No labs passed yet.',
  'لم تُقدّم الاختبار الشامل بعد.':'You have not completed the practice exam yet.',
  'صُمّمت هذه المنصّة من قبل ريان أبو جلود.':'Designed by Rayan Abu Jaloud.',
  'مقدمة في البرمجة':'Introduction to Programming', 'بنية برنامج Java':'Java Program Structure',
  'العمليات والتعبيرات':'Operators & Expressions', 'الإدخال والإخراج':'Input & Output',
  'الشروط واتخاذ القرار':'Selection Statements', 'الحلقات والتكرار':'Loops', 'الدوال والكائنات':'Methods & Objects',
  'الحاسوب ولغات البرمجة وأول برنامج':'Computers, languages, and your first program',
  'صياغة البرنامج والتسمية والطباعة':'Syntax, identifiers, and output',
  'الحساب والمقارنة وأولوية العمليات':'Arithmetic, comparisons, and operator precedence',
  'قراءة البيانات وعرضها':'Reading and displaying data',
  'الفروع الشرطية وتعدّد الحالات':'Conditional branches and multiple cases',
  'الحلقات البسيطة والمتداخلة':'Simple and nested loops',
  'الدوال والمعاملات والمُنشئات':'Methods, parameters, and constructors',
  'شوف وين وصلت، وكمل بنفس النفس. تُحفَظ بيانات التعلّم في هذا المتصفح.':'See where you are and keep going. Learning progress is saved in this browser.',
  'اختر المادة للوصول إلى بنك أسئلتها وتدريباتها.':'Select a course to open its question bank and practice activities.',
  'سيظهر بنك الأسئلة عند إضافة المادة.':'The question bank will appear when the course opens.',
  'كل خطوة صغيرة هون بتفرّق معك بالامتحان. أجب بالإنجليزية وراجع التفسير بالعربية بعد التصحيح.':'Each step helps you prepare. Answer in English and review the Arabic explanations after grading.',
  'هون بتفهم المادة من جذورها، مو بس بتمرّ عليها.':'Build a solid understanding of the material.',
  'اضبط طريقة عرض المحتوى الدراسي.':'Customize how the course content is displayed.',
  'إدارة حسابك والوصول إلى تقدّمك الدراسي.':'Manage your account and access your learning progress.',
  'تسجيل الدخول عبر Google قيد الإعداد. يُحفَظ تقدّمك حاليًا في هذا المتصفح.':'Google sign-in is in development. Your progress is currently saved in this browser.',
  'ماذا تقدّم منصة Masar EDU؟':'What does Masar EDU offer?',
  'شرح وملخّصات':'Explanations and summaries', 'مختبرات مواد البرمجة':'Programming labs', 'تدريب للاختبار':'Exam preparation', 'تقدّمك':'Your progress',
  'بالعربية مع المصطلحات التقنية باللغة الإنجليزية.':'in Arabic with English technical vocabulary.',
  'تتضمّن محرّرًا للتجربة، وتصحيح لحالات مختلفة، وحل نموذجي.':'with a code editor, test cases, and model solutions.',
  'بأسئلة باللغة الإنجليزية وتلميحات لفهم المطلوب وتفسير بعد الإجابة.':'with English questions, hints, and explanations.',
  'يعرض الفصول المكتملة ويتيح العودة إلى آخر درس أو مختبر.':'shows completed chapters and lets you return to your last lesson or lab.',
  'للاستفسار عن المادة أو المختبرات، أو لإرسال ملاحظات حول المنصة، افتح محادثة عبر واتساب.':'Use WhatsApp for course and lab questions or feedback about the platform.',
  'Masar EDU منصة لمواد كلية تكنولوجيا المعلومات. بدأنا بمادة أساسيات البرمجة بلغة Java، وستُضاف المواد الأخرى على مراحل.':'Masar EDU supports IT courses. Java Programming Fundamentals is available now, with more courses to follow.',
  'اختصرنا عليك اللف والدوران، وخلّينا الفهم واضح. حدّد الفعل والمفهوم والقيد قبل كتابة الحل.':'Read each exam question for its action verb, concept, and constraints before answering.',
  'تشغيل أول برنامج':'Running your first program', 'تنسيق المخرجات':'Formatting output',
  'العمليات والإسناد':'Operators and assignment', 'قراءة بيانات الطالب':'Reading student data',
  'القرارات والقوائم':'Decisions and menus', 'while و do-while':'while and do-while',
  'for والأنماط':'for loops and patterns', 'الدوال وتطبيقاتها':'Methods in practice'
}));

function ui(arabic, english = englishLabels.get(arabic) || arabic) {
  return masarLanguage === 'en' ? english : arabic;
}

if (masarLanguage === 'en') {
  document.documentElement.lang = 'en';
  document.querySelectorAll('[dir="rtl"]:not([lang="ar"])').forEach(node => { node.dir = 'ltr'; });
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement.closest('script, style, code, pre, textarea, [lang="ar"], [data-en]')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    }
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const phrase = node.data.trim();
    if (englishLabels.has(phrase)) node.data = node.data.replace(phrase, englishLabels.get(phrase));
  }
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
  for (const node of document.querySelectorAll('[aria-label], [placeholder]')) {
    for (const attr of ['aria-label', 'placeholder']) {
      const text = node.getAttribute(attr);
      if (englishLabels.has(text)) node.setAttribute(attr, englishLabels.get(text));
    }
  }
  const [title] = document.title.split(' | ');
  document.title = ui(title) + ' | Masar EDU';
}

function setMasarLanguage(language) {
  const url = new URL(location.href);
  try {
    localStorage.setItem(masarLanguageKey, language);
    url.searchParams.delete('lang');
  } catch {
    url.searchParams.set('lang', language);
  }
  if (url.href === location.href) location.reload();
  else location.replace(url);
}

const languageSetting = document.querySelector('[data-language-setting]');
if (languageSetting) {
  languageSetting.value = masarLanguage;
  languageSetting.addEventListener('change', () => setMasarLanguage(languageSetting.value));
}
const languageToggle = document.querySelector('[data-language-toggle]');
languageToggle.textContent = ui('English', 'العربية');
languageToggle.lang = ui('en', 'ar');
languageToggle.addEventListener('click', () => setMasarLanguage(ui('en', 'ar')));
window.addEventListener('pageshow', event => {
  if (event.persisted && getMasarLanguage() !== masarLanguage) location.reload();
});
