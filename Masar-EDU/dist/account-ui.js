/* Phase 05.4 — account UI. Identity and draft are scoped to this document. */
;(() => {
  'use strict';
  const root = document.getElementById('student-account');
  const link = document.querySelector('.side-link[href="/account/"]');
  if (!root && !link) return;
  const en = document.documentElement.lang.startsWith('en') ||
    (typeof masarLanguage !== 'undefined' && masarLanguage === 'en');
  const t = (ar, english) => en ? english : ar;
  const auth = window.MasarAuthClient;
  const progressScope = window.MasarProgress;
  const labels = {
    guest: t('ضيف','Guest'), disabled: t('معطّل','Disabled'),
    authenticated: t('متصل','Signed in'), unavailable: t('غير متاح','Unavailable'),
    checking: t('تحقّق…','Checking…')
  };
  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  const badge = element('span', '', 'student-state');
  link?.append(badge);
  function status(value) {
    if (root) root.dataset.session = value;
    badge.dataset.state = value;
    badge.textContent = labels[value];
    link?.setAttribute('aria-label', t('حسابي','My account') + ' — ' + labels[value]);
  }

  const message = element('p', '', 'student-message');
  message.setAttribute('role','status');
  message.setAttribute('aria-atomic','true');
  const panel = element('div', '', 'student-body');
  let callback = null;
  if (root) {
    const url = new URL(location.href);
    const returned = url.searchParams.getAll('auth');
    if (returned.length) {
      callback = returned.length === 1 && ['success', 'error'].includes(returned[0]) ? returned[0] : null;
      url.searchParams.delete('auth');
      history.replaceState(history.state,'',url);
    }
    root.dir = en ? 'ltr' : 'rtl';
    const article = root.closest('article');
    article.dir = root.dir;
    article.querySelector('h1').textContent = t('حسابي','My account');
    article.classList.add('student-page');
    const local = element('section', '', 'student-local student-card');
    const progress = article.querySelector('a[href="/progress/"]');
    const info = article.querySelector('.lead');
    info.className = 'student-note';
    info.textContent = t('التقدّم المحلي في هذا المتصفح مشترك بين الحسابات، ولا تتم مزامنته تلقائيًا.',
      'Device-local study records are shared across accounts using this browser and are not synced automatically.');
    const details = element('div', '', 'student-local-copy');
    const title = element('h2', t('تقدّمي الدراسي','Learning progress'));
    title.id = 'student-progress-title';
    local.setAttribute('aria-labelledby', title.id);
    details.append(title, info);
    if (typeof loadDeviceProgress === 'function' && typeof chapterCount !== 'undefined') {
      const progressData = loadDeviceProgress();
      if (progressData.started && Array.isArray(progressData.done)) {
        details.append(element('p',t('فصول Java المكتملة على هذا الجهاز: ','Java chapters completed on this device: ') +
          progressData.done.length + ' / ' + chapterCount, 'student-local-summary'));
      }
    }
    progress.className = 'button alt student-progress';
    progress.textContent = t('عرض تقدّمي','View progress');
    local.append(details, progress);
    root.replaceChildren(panel, message, local);
  }

  function feedback(text = '', tone = 'info') {
    message.textContent = text;
    message.dataset.tone = tone;
    message.hidden = !text;
  }
  function problem(error) {
    if (error?.status === 429) return t('طلبات كثيرة. حاول بعد قليل.','Too many requests. Try again later.');
    if (error?.status === 400 && operation === 'save') return t('راجع الاسم واللغة.','Check the name and language.');
    if (error?.status === 403) return t('رُفض الطلب. افتح المنصة من عنوانها المحلي المعتمد.','Request denied. Use the approved local address.');
    return t('تعذّر إكمال الطلب. حاول مجددًا.','Request unavailable. Please try again.');
  }
  function action(label, fn, primary = false) {
    const button = element('button', label, primary ? 'button' : 'button alt');
    button.type = 'button';
    button.addEventListener('click', fn);
    return button;
  }

  let busy = false, pending = false, operation = '', authInvalidated = false;
  let identity = '', draft = null, syncEditor = null;
  let generation = 0, academicDraft = null, syncAcademic = null, syncExport = null, syncOverview = null;
  let accountBasic = null, accountDetails = null;
  let redirecting = false, redirectTimer = null;
  function lock(value) {
    busy = value;
    root?.setAttribute('aria-busy', String(value));
    panel.querySelectorAll('button,input,select').forEach(n => { n.disabled = value; });
    syncEditor?.();
    syncAcademic?.();
    syncExport?.();
  }
  function finish() {
    operation = '';
    lock(false);
    if (pending) { pending = false; refresh(true); }
  }
  async function run(kind, task, preserveFeedback = false) {
    if (busy || redirecting) return;
    operation = kind;
    lock(true);
    if (!preserveFeedback) feedback();
    try { await task(); }
    catch (error) { feedback(problem(error), 'error'); }
    finally { if (!redirecting) finish(); }
  }
  function stopRedirect() {
    if (redirectTimer !== null) window.clearTimeout(redirectTimer);
    redirectTimer = null;
    redirecting = false;
  }
  function login() {
    run('login', async () => {
      feedback(t('جارٍ فتح صفحة تسجيل الدخول…','Opening sign-in…'));
      const url = await auth.startGoogle();
      redirecting = true;
      progressScope?.authStart();
      try {
        location.assign(url);
        // Keep the button locked during navigation. If this document is still
        // active after the hand-off, release it so the user can retry.
        redirectTimer = window.setTimeout(() => {
          stopRedirect();
          progressScope?.authEnd();
          feedback(t('تعذّر فتح صفحة تسجيل الدخول. حاول مجددًا.','Could not open sign-in. Try again.'), 'error');
          finish();
        }, 12000);
      } catch (error) {
        stopRedirect();
        progressScope?.authEnd();
        throw error;
      }
    });
  }

  // Identity, editor and learning progress are separate sections so additional
  // account features can be added without modifying the auth transport.
  function identityCard(title, description, state, email) {
    const card = element('section', '', 'student-card student-identity');
    card.dataset.state = state;
    card.setAttribute('aria-labelledby', 'student-identity-title');
    const avatar = element('div', '', 'student-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const copy = element('div', '', 'student-copy');
    const heading = element('h2', title, 'student-identity-title');
    heading.id = 'student-identity-title';
    heading.dir = 'auto';
    copy.append(heading);
    if (email) {
      const address = element('bdi', email, 'student-email');
      address.dir = 'ltr';
      copy.append(address);
    }
    const meta = element('p', '', 'student-meta');
    const stateLabel = element('span', labels[state], 'student-connection');
    stateLabel.dataset.state = state;
    meta.append(stateLabel, element('span', description, 'student-description'));
    copy.append(meta);
    const actions = element('div', '', 'student-identity-actions');
    card.append(avatar, copy, actions);
    return {card, heading, actions, avatar, copy};
  }

  function checking(signingOut = false) {
    syncEditor = null;
    status('checking');
    if (!root) return;
    const view = identityCard(
      signingOut ? t('جارٍ تسجيل الخروج…','Signing out…') : t('جارٍ التحقق من الجلسة…','Checking session…'),
      t('يمكنك متابعة دراستك محليًا.','You can keep studying locally.'),
      'checking');
    panel.replaceChildren(view.card);
  }
  function anonymous(state, note = '', tone = 'info') {
    if(state==='guest'||state==='disabled')progressScope?.observeSession({status:state});
    generation++;
    identity = '';
    draft = null; academicDraft = null;
    accountBasic = accountDetails = null;
    syncAcademic = syncExport = syncOverview = null;
    syncEditor = null;
    status(state);
    if (!root) return;
    const title = state === 'guest' ? t('تصفّح كضيف','Browsing as a guest') :
      state === 'disabled' ? t('تسجيل الدخول معطّل','Sign-in is disabled') :
        t('تعذّر التحقّق من الجلسة','Session unavailable');
    const description = state === 'guest' ?
      t('سجّل الدخول لإدارة ملفك الشخصي وبياناتك الأكاديمية.','Sign in to manage your personal and academic profile.') :
      state === 'disabled' ?
        t('يمكنك متابعة الدروس والامتحانات كضيف.','You can continue lessons and exams as a guest.') :
        t('يمكنك متابعة الدراسة أثناء انقطاع الاتصال.','You can keep studying while the service is offline.');
    const view = identityCard(title, description, state);
    panel.replaceChildren(view.card);
    if (state === 'guest') {
      view.actions.append(action(t('تسجيل الدخول باستخدام Google','Sign in with Google'), login, true));
    } else if (state === 'disabled') {
      const lessons = element('a', t('تصفّح المواد','Browse courses'), 'button');
      lessons.href = '/courses/';
      view.actions.append(lessons);
    } else view.actions.append(action(t('إعادة المحاولة','Try again'), () => refresh()));
    feedback(note, tone);
  }
  function logout() {
    run('logout', async () => {
      progressScope?.authStart();
      generation++;
      identity = '';
      draft = null; academicDraft = null;
      accountBasic = accountDetails = null;
      syncAcademic = syncExport = syncOverview = null;
      checking(true);
      try {
        const result = await auth.logout();
        if (result.revocation === 'unconfirmed') {
          await check(t('تعذّر تأكيد إنهاء الجلسة لدى المزوّد.','Provider sign-out could not be confirmed.'), 'warning');
        } else anonymous(result.status, t('تم تسجيل الخروج.','Signed out.'), 'success');
      } catch { await check(t('تعذّر تأكيد تسجيل الخروج.','Could not confirm sign-out.'), 'warning'); }
      finally { progressScope?.authEnd(); }
    });
  }

  function profileCard() {
    const card = element('section', '', 'student-card student-profile');
    const heading = element('h2', t('الملف الشخصي','Personal profile'));
    heading.id = 'student-profile-title';
    card.setAttribute('aria-labelledby', heading.id);
    card.append(heading);
    return card;
  }
  function field(labelText, control, hint) {
    const wrapper = element('div', '', 'student-field');
    const label = element('label', labelText);
    label.htmlFor = control.id;
    hint.id = control.id + '-hint';
    control.setAttribute('aria-describedby', hint.id);
    wrapper.append(label, control, hint);
    return wrapper;
  }

  function editor(card, profile, view) {
    let saved = profile;
    const editorIdentity = identity, editorToken = generation;
    const name = element('input');
    name.id = 'student-name';
    name.type = 'text';
    name.dir = 'auto';
    name.placeholder = t('طالب','Student');
    name.autocomplete = 'nickname';
    name.value = draft?.displayName ?? profile.displayName;
    const locale = element('select');
    locale.id = 'student-locale';
    locale.add(new Option('العربية','ar'));
    locale.add(new Option('English','en'));
    locale.value = draft?.locale ?? profile.locale;
    const form = element('form');
    form.setAttribute('aria-labelledby', 'student-profile-title');
    const count = element('span', '', 'student-field-hint student-name-count');
    const countLabel = element('span');
    const countValue = element('bdi', '', 'student-count-value');
    countValue.dir = 'ltr';
    count.append(countLabel, countValue);
    const languageNote = element('span', t('لا يغيّر هذا الخيار لغة واجهة المنصّة.','This does not change the interface language.'), 'student-field-hint');
    form.append(
      field(t('الاسم المعروض','Display name'), name, count),
      field(t('لغة الملف الشخصي','Profile language'), locale, languageNote)
    );
    const foot = element('div', '', 'student-form-footer');
    const changeState = element('span', '', 'student-change-state');
    changeState.setAttribute('role', 'status');
    const actions = element('div', '', 'student-form-actions');
    const save = element('button',t('حفظ التغييرات','Save changes'),'button student-save');
    save.type = 'submit';
    const reset = action(t('تراجع','Discard changes'), () => {
      name.value = saved.displayName;
      locale.value = saved.locale;
      draft = null;
      feedback();
      syncEditor?.();
    });
    reset.classList.add('student-reset');
    actions.append(reset, save);
    foot.append(changeState, actions);
    form.append(foot);
    const values = () => ({displayName:name.value,locale:locale.value});
    const dirty = () => name.value !== saved.displayName || locale.value !== saved.locale;
    const invalid = () => [...name.value.trim()].length > 80 || /\p{Cc}/u.test(name.value);
    syncEditor = () => {
      const changed = dirty();
      const bad = invalid();
      countLabel.textContent = bad ? t('استخدم حتى 80 حرفًا دون محارف تحكّم.','Use up to 80 characters without control characters.') :
        t('عدد الأحرف: ','Characters: ');
      countValue.textContent = [...name.value.trim()].length + ' / 80';
      countValue.hidden = bad;
      count.dataset.invalid = String(bad);
      name.setAttribute('aria-invalid', String(bad));
      changeState.textContent = changed ? t('تغييرات غير محفوظة','Unsaved changes') : t('لا توجد تغييرات','No changes');
      changeState.dataset.dirty = String(changed);
      reset.disabled = busy || !changed;
      save.disabled = busy || !changed || bad;
      save.textContent = busy && operation === 'save' ? t('جارٍ الحفظ…','Saving…') : t('حفظ التغييرات','Save changes');
    };
    const onEdit = () => {
      draft = dirty() ? values() : null;
      feedback();
      syncEditor();
    };
    name.addEventListener('input', onEdit);
    locale.addEventListener('change', onEdit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (busy || !dirty() || !owns(editorIdentity,editorToken,card)) return;
      if (invalid()) { name.focus(); return; }
      run('save', async () => {
        feedback(t('جارٍ حفظ الملف الشخصي…','Saving profile…'));
        const patch = values();
        patch.displayName = patch.displayName.trim();
        try {
          const result = await auth.updateProfile(editorIdentity, patch);
          if (!owns(editorIdentity,editorToken,card)) return;
          saved = result;
          draft = null;
          name.value = saved.displayName;
          locale.value = saved.locale;
          accountBasic = saved; initials(view,saved); syncOverview?.();
          feedback(t('تم حفظ الملف الشخصي.','Profile saved.'), 'success');
        } catch (error) {
          if (!owns(editorIdentity,editorToken,card)) return;
          if (error?.status !== 401) throw error;
          await check(t('لم يتم تأكيد صلاحية الجلسة أثناء الحفظ. لم تُحفظ التغييرات.','Session authorization could not be confirmed. Changes were not saved.'), 'warning');
        }
      });
    });
    card.append(form);
    syncEditor();
  }
  function section(title, id, cls = '') {
    const card = element('section', '', 'student-card student-extra ' + cls);
    const heading = element('h2', title);
    heading.id = id;
    card.setAttribute('aria-labelledby', id);
    card.append(heading);
    return card;
  }
  function initials(view, profile) {
    const name = profile.displayName.trim();
    const words = name.split(/\s+/u).filter(Boolean);
    const chars = words.slice(0, 2).map(word => [...word].find(c => /[\p{L}\p{N}]/u.test(c)) || '').join('');
    view.avatar.textContent = chars.toLocaleUpperCase() || 'M';
    view.avatar.dataset.initials = 'true';
    view.heading.textContent = name || t('طالب','Student');
  }
  function overviewCard() {
    const card = section(t('اكتمال الملف الشخصي','Profile completion'), 'student-overview-title', 'student-overview');
    const text = element('p', '', 'student-completion-label');
    const meter = element('progress', '', 'student-completion');
    meter.max = 10;
    meter.setAttribute('aria-labelledby', 'student-overview-title');
    const note = element('p', t('المعلومات اختيارية ولا تؤثر على إمكانية الدراسة.','These details are optional and do not affect access to learning.'));
    card.append(text, meter, note);
    syncOverview = () => {
      if (!accountBasic || !accountDetails) {
        text.textContent = t('لم تكتمل قراءة بيانات الملف.','Profile details are not fully loaded.');
        meter.hidden = true;
        return;
      }
      const values = [accountBasic.displayName, ...academicKeys.map(key => accountDetails[key])];
      const filled = values.filter(v => typeof v === 'string' ? !!v.trim() : Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined).length;
      text.textContent = t('الحقول المعبأة: ','Fields completed: ') + filled + ' / 10';
      meter.hidden = false;
      meter.value = filled;
    };
    syncOverview();
    return card;
  }

  const academicKeys = ['university','major','academicYear','bio','programmingLevel',
    'preferredLanguages','learningGoal','weeklyGoalMinutes','learningFormat'];
  // IDs and labels intentionally match the existing Studio catalog.
  const languages = [['java','Java'],['python','Python'],['sql','SQL'],['javascript','JavaScript'],
    ['typescript','TypeScript'],['html','HTML'],['css','CSS'],['c','C'],['cpp','C++'],
    ['csharp','C#'],['php','PHP'],['go','Go']];
  const owns = (id, token, card) => identity === id && generation === token && panel.contains(card);
  function academicEditor(card, details, id, token) {
    let saved = details, saving = false;
    const form = element('form', '', 'student-academic-form');
    form.noValidate = true;
    form.setAttribute('aria-labelledby', 'student-academic-title');
    const controls = {};
    function inputField(key, label, type, min, max) {
      const input = element('input');
      input.id = 'student-' + key;
      input.type = type;
      input.dir = type === 'number' ? 'ltr' : 'auto';
      if (type === 'number') { input.min = String(min); input.max = String(max); input.step = '1'; }
      const hint = element('span', type === 'number' ? t('اختياري، من ','Optional, from ') + min + ' – ' + max :
        t('اختياري، حتى ','Optional, up to ') + max + t(' حرفًا',' characters'), 'student-field-hint');
      controls[key] = input;
      const wrapper = field(label,input,hint);
      form.append(wrapper);
      return input;
    }
    function selectField(key,label,options) {
      const input = element('select');
      input.id = 'student-' + key;
      input.add(new Option(t('غير محدد','Not set'),''));
      for (const [value,ar,english] of options) input.add(new Option(t(ar,english),value));
      controls[key] = input;
      form.append(field(label,input,element('span',t('اختياري','Optional'),'student-field-hint')));
    }
    inputField('university',t('الجامعة','University'),'text',0,120);
    inputField('major',t('التخصص','Major'),'text',0,120);
    inputField('academicYear',t('السنة الدراسية','Academic year'),'number',1,10);
    inputField('bio',t('نبذة شخصية','Bio'),'text',0,500);
    const studyHeading = element('h3',t('الأهداف والتفضيلات الدراسية','Study goals & preferences'),'student-wide');
    form.append(studyHeading);
    selectField('programmingLevel',t('المستوى البرمجي','Programming level'),[
      ['beginner','مبتدئ','Beginner'],['intermediate','متوسط','Intermediate'],['advanced','متقدم','Advanced']]);
    selectField('learningFormat',t('أسلوب التعلم','Learning format'),[
      ['reading','القراءة','Reading'],['practice','التطبيق','Practice'],['visual','بصري','Visual'],['mixed','متنوع','Mixed']]);
    const goal = inputField('learningGoal',t('الهدف الدراسي','Learning goal'),'text',0,500);
    goal.closest('.student-field').classList.add('student-wide');
    const hours = inputField('goalHours',t('ساعات الدراسة أسبوعيًا','Weekly study hours'),'number',0,168);
    const minutes = inputField('goalMinutes',t('الدقائق الإضافية أسبوعيًا','Additional weekly minutes'),'number',0,59);
    const goalHelp = element('p', t('اترك الساعات والدقائق فارغة لإزالة الهدف. الصفر هدف صريح.','Leave both fields blank to clear the goal. Zero is an explicit goal.'),'student-wide student-field-hint');
    form.append(goalHelp);
    const choices = element('fieldset', '', 'student-languages student-wide');
    choices.append(element('legend',t('لغات البرمجة المفضلة','Preferred programming languages')));
    const choicesGrid = element('div', '', 'student-language-grid');
    const checks = languages.map(([value,label]) => {
      const box = element('input'); box.type = 'checkbox'; box.value = value; box.id = 'student-language-' + value;
      const wrapper = element('label', '', 'student-language-choice'); wrapper.htmlFor = box.id;
      const name = element('span',label); name.dir = 'ltr';
      wrapper.append(box,name); choicesGrid.append(wrapper);
      return box;
    });
    choices.append(choicesGrid);
    form.append(choices);
    const feedbackEl = element('p','','student-academic-feedback student-wide');
    feedbackEl.setAttribute('role','status');
    const change = element('span','','student-academic-change');
    change.setAttribute('role','status');
    const save = element('button',t('حفظ البيانات الأكاديمية','Save academic details'),'button student-academic-save');
    save.type = 'submit';
    const reset = action(t('تراجع','Discard academic changes'),() => {
      write(saved); academicDraft = null; feedbackEl.textContent = ''; sync();
    });
    reset.classList.add('student-academic-reset');
    const foot = element('div','','student-form-footer');
    const actions = element('div','','student-form-actions');
    actions.append(reset,save); foot.append(change,actions);
    form.append(foot,feedbackEl);
    function write(data) {
      for (const key of academicKeys) {
        if (key === 'preferredLanguages' || key === 'weeklyGoalMinutes') continue;
        controls[key].value = data[key] ?? '';
      }
      const goal = data.weeklyGoalMinutes;
      hours.value = goal === null ? '' : Math.floor(goal / 60);
      minutes.value = goal === null ? '' : goal % 60;
      for (const box of checks) box.checked = data.preferredLanguages.includes(box.value);
    }
    function raw() {
      return { values:Object.fromEntries(Object.entries(controls).map(([key,control]) => [key,control.value])),
        languages:checks.filter(box => box.checked).map(box => box.value) };
    }
    function restoreDraft(value) {
      for (const [key,v] of Object.entries(value.values)) controls[key].value = v;
      for (const box of checks) box.checked = value.languages.includes(box.value);
    }
    const equivalent = (a,b) => Array.isArray(a) && Array.isArray(b) ?
      a.length === b.length && a.every(v => b.includes(v)) : a === b;
    function read() {
      const patch = {}, invalidFields = [];
      for (const [key,max] of [['university',120],['major',120],['bio',500],['learningGoal',500]]) {
        const value = controls[key].value;
        if ([...value].length > max || /\p{Cc}/u.test(value)) invalidFields.push(controls[key]);
        patch[key] = value.trim() || null;
      }
      const number = (control,min,max) => {
        if (control.validity.badInput) { invalidFields.push(control); return null; }
        if (control.value === '') return null;
        const value = Number(control.value);
        if (!Number.isInteger(value) || value < min || value > max) invalidFields.push(control);
        return value;
      };
      patch.academicYear = number(controls.academicYear,1,10);
      const h = number(hours,0,168), m = number(minutes,0,59);
      patch.weeklyGoalMinutes = h === null && m === null ? null : (h ?? 0)*60 + (m ?? 0);
      if (patch.weeklyGoalMinutes !== null && patch.weeklyGoalMinutes > 10080) invalidFields.push(minutes);
      patch.programmingLevel = controls.programmingLevel.value || null;
      patch.learningFormat = controls.learningFormat.value || null;
      patch.preferredLanguages = checks.filter(box => box.checked).map(box => box.value);
      const changed = Object.fromEntries(academicKeys.filter(key => !equivalent(patch[key],saved[key])).map(key => [key,patch[key]]));
      return {changed, invalidFields};
    }
    function sync() {
      const {changed,invalidFields} = read();
      for (const control of Object.values(controls)) control.setAttribute('aria-invalid', String(invalidFields.includes(control)));
      const dirty = Object.keys(changed).length > 0 || invalidFields.length > 0;
      for (const node of form.querySelectorAll('button,input,select')) node.disabled = busy || saving;
      save.disabled = busy || saving || !dirty || invalidFields.length > 0;
      reset.disabled = busy || saving || !dirty;
      save.textContent = saving ? t('جارٍ الحفظ…','Saving…') : t('حفظ البيانات الأكاديمية','Save academic details');
      change.dataset.dirty = String(dirty);
      change.textContent = invalidFields.length ? t('راجع حدود الحقول المحددة.','Check the highlighted field limits.') :
        dirty ? t('تغييرات غير محفوظة','Unsaved changes') : t('لا توجد تغييرات','No changes');
    }
    write(saved);
    if (academicDraft) restoreDraft(academicDraft);
    form.addEventListener('input',() => {
      academicDraft = raw(); feedbackEl.textContent = ''; sync();
    });
    form.addEventListener('change',() => {
      academicDraft = raw(); feedbackEl.textContent = ''; sync();
    });
    form.addEventListener('submit',async event => {
      event.preventDefault();
      const {changed,invalidFields} = read();
      if (busy || saving || !owns(id,token,card) || !Object.keys(changed).length || invalidFields.length) return;
      saving = true; sync();
      feedbackEl.textContent = t('جارٍ حفظ البيانات…','Saving academic details…');
      feedbackEl.dataset.tone = 'info';
      try {
        const result = await auth.updateProfileDetails(id,changed);
        if (!owns(id,token,card)) return;
        saved = result; accountDetails = result; academicDraft = null; write(result);
        syncOverview?.();
        feedbackEl.textContent = t('تم حفظ البيانات الأكاديمية.','Academic details saved.');
        feedbackEl.dataset.tone = 'success';
      } catch (error) {
        if (!owns(id,token,card)) return;
        if (error?.status === 401) { anonymous('guest',t('انتهت الجلسة. سجّل الدخول مجددًا.','Session expired. Sign in again.'),'warning'); return; }
        feedbackEl.textContent = problem(error);
        feedbackEl.dataset.tone = 'error';
      } finally {
        saving = false;
        if (owns(id,token,card)) sync();
      }
    });
    card.append(form);
    syncAcademic = sync;
    sync();
  }
  async function loadAcademic(card,id,token) {
    const loading = element('p',t('جارٍ تحميل البيانات الأكاديمية…','Loading academic details…'));
    card.append(loading);
    try {
      const details = await auth.getProfileDetails(id);
      if (!owns(id,token,card)) return;
      accountDetails = details; syncOverview?.();
      loading.remove();
      academicEditor(card,details,id,token);
    } catch (error) {
      if (!owns(id,token,card)) return;
      if (error?.status === 401) { anonymous('guest',t('انتهت الجلسة. سجّل الدخول مجددًا.','Session expired. Sign in again.'),'warning'); return; }
      loading.textContent = t('تعذّر تحميل البيانات الأكاديمية.','Could not load academic details.');
      card.append(action(t('إعادة تحميل البيانات','Retry academic details'),() => {
        if (busy || !owns(id,token,card)) return;
        card.replaceChildren(card.firstElementChild); loadAcademic(card,id,token);
      }));
    }
  }
  function preferencesCard() {
    const card = section(t('تفضيلات المنصة','Platform preferences'),'student-preferences-title');
    const note = element('p',t('لغة الواجهة وحجم النص محفوظان على هذا الجهاز، وهما مستقلان عن لغة الملف الشخصي.','Interface language and text size are saved on this device, separately from your profile language.'));
    const link = element('a',t('إعدادات العرض','Display settings'),'button alt');
    link.href = '/settings/';
    card.append(note,link);
    return card;
  }
  function privacyCard(id,token) {
    const card = section(t('الخصوصية والحساب','Privacy & account'),'student-privacy-title');
    card.append(element('p',t('ملفك الشخصي خاص بحسابك. يمكنك تنزيل ملف JSON يحتوي على بيانات الحساب والملف الشخصي والأكاديمي فقط، دون التقدّم المحلي أو رموز الدخول.','Your profile is private to your account. Download a JSON file of account, personal and academic data only, without local progress or sign-in tokens.')));
    const message = element('p','','student-export-feedback');
    message.setAttribute('role','status');
    let exporting = false;
    const button = action(t('تصدير بيانات الحساب','Export account data'),async () => {
      if (busy || exporting || !owns(id,token,card)) return;
      exporting = true; button.disabled = true; message.textContent = t('جارٍ تجهيز الملف…','Preparing export…');
      try {
        const data = await auth.exportAccountData(id);
        if (!owns(id,token,card) || document.hidden) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
        try {
          const download = element('a'); download.href = url; download.download = 'masar-student-account.json';
          document.body.append(download); download.click(); download.remove();
          message.textContent = t('تم طلب تنزيل الملف. احتفظ به في مكان آمن.','Download requested. Keep the file somewhere safe.');
        } finally { window.setTimeout(() => URL.revokeObjectURL(url),1000); }
      } catch (error) {
        if (owns(id,token,card)) message.textContent = problem(error);
      } finally {
        exporting = false;
        if (owns(id,token,card)) button.disabled = busy;
      }
    });
    button.classList.add('student-export');
    syncExport = () => { button.disabled = busy || exporting; };
    card.append(button,message);
    return card;
  }

  async function check(note = '', tone = 'info', preserveFeedback = false) {
    const token = ++generation;
    syncAcademic = syncExport = syncOverview = null;
    accountBasic = accountDetails = null;
    let session;
    const returned = callback;
    const previousState = badge.dataset.state;
    const previousId = identity;
    const previous = preserveFeedback && (previousState !== 'authenticated' || syncEditor !== null)
      ? {text:message.textContent, tone:message.dataset.tone} : null;

    try {
      session = await (progressScope ? progressScope.getSession() : auth.getSession());
      if(token!==generation)return;
      if(returned)progressScope?.authEnd();
      // A callback is only a UI hint. Consume it after the server session
      // responds, rather than losing it during a temporary network failure.
      callback = null;
      if (['guest','disabled'].includes(session.status)) {
        const expired = previousId ? t('انتهت الجلسة.','Session expired.') : '';
        const failed = returned === 'success' ?
          t('لم نتمكن من تأكيد جلسة تسجيل الدخول. حاول مجددًا.','Sign-in could not be verified. Try again.') :
          returned === 'error' ? t('لم يكتمل تسجيل الدخول. حاول مجددًا.','Sign-in did not complete. Try again.') : '';
        const detail = note || expired || failed;
        const same = previousState === session.status ? previous : null;
        anonymous(session.status, detail || same?.text || '',
          note ? tone : detail ? 'warning' : same?.tone || 'info');
        return;
      }
    } catch (error) {
      if(token!==generation)return;
      progressScope?.observeSession(null);
      anonymous('unavailable', note ? note + ' ' + problem(error) : problem(error), 'error');
      return;
    }
    status('authenticated');
    if (!root) return;
    const {id,email} = session.user;
    if (identity !== id) { draft = null; academicDraft = null; }
    identity = id;
    const same = previousState === 'authenticated' && previousId === id ? previous : null;
    const returnedNote = returned === 'success' ?
      t('تم التحقق من جلسة تسجيل الدخول.','Sign-in session verified.') :
      returned === 'error' ? t('لم يكتمل طلب تسجيل الدخول الأخير، لكن جلستك الحالية متصلة.','The last sign-in attempt did not complete, but your current session is active.') : '';
    syncEditor = null;
    feedback(note || returnedNote || same?.text || '',
      note ? tone : returnedNote ? returned === 'success' ? 'success' : 'warning' : same?.tone || 'info');
    const view = identityCard(t('طالب','Student'), t('نوع الحساب: طالب','Account type: Student'), 'authenticated', email);
    view.actions.append(action(t('تسجيل الخروج','Sign out'),logout));
    const card = profileCard();
    const loading = element('p',t('جارٍ تحميل الملف الشخصي…','Loading profile…'),'student-profile-loading');
    card.append(loading);
    const overview = overviewCard();
    const academic = section(t('البيانات الأكاديمية','Academic profile'),'student-academic-title','student-academic');
    panel.replaceChildren(view.card, overview, card, academic, preferencesCard(), privacyCard(id,token));
    lock(true);
    loadAcademic(academic,id,token);
    try {
      const profile = await auth.getProfile(id);
      if (!owns(id,token,card)) return;
      accountBasic = profile; initials(view,profile);
      const date = new Intl.DateTimeFormat(en ? 'en' : 'ar-JO',{dateStyle:'medium'}).format(new Date(profile.createdAt));
      view.copy.append(element('p',t('تاريخ إنشاء الملف: ','Profile created: ') + date,'student-created'));
      syncOverview?.();
      loading.remove();
      editor(card, profile, view);
    } catch (error) {
      if (!owns(id,token,card)) return;
      if (error?.status === 401) {
        anonymous('guest',t('انتهت الجلسة. سجّل الدخول مجددًا.','Session expired. Sign in again.'), 'warning');
        return;
      }
      loading.textContent = t('تعذّر تحميل الملف الشخصي.','Could not load the profile.');
      card.append(action(t('إعادة تحميل الملف','Retry profile'), () => refresh()));
      feedback(problem(error), 'error');
    }
  }
  function refresh(quiet = false) {
    if (authInvalidated) return;
    if (busy || redirecting) {
      // Coalesce repeated restoration events into one follow-up check;
      // a session may have changed even during the current request.
      pending = true;
      return;
    }
    run('check', () => check('', 'info', quiet), quiet);
  }
  window.addEventListener('masar-auth-invalidate',()=>{
    authInvalidated=true;generation++;identity='';draft=null;academicDraft=null;
    accountBasic=accountDetails=null;syncAcademic=syncExport=syncOverview=null;
    checking();feedback();
  });
  window.addEventListener('masar-auth-refresh',()=>{authInvalidated=false;refresh(true);});
  feedback();
  checking();
  refresh();
  window.addEventListener('pagehide', () => {
    generation++;
    if (redirectTimer !== null) window.clearTimeout(redirectTimer);
    redirectTimer = null;
  });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    if (redirecting) {
      stopRedirect();
      progressScope?.authEnd();
      pending = false;
      operation = '';
      lock(false);
      feedback();
    }
    refresh(true);
  });
  if (root) document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh(true);
  });
})();
