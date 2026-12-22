/* Phase 05.3 — account UI. Identity and draft are scoped to this document. */
;(() => {
  'use strict';
  const root = document.getElementById('student-account');
  const link = document.querySelector('.side-link[href="/account/"]');
  if (!root && !link) return;
  const en = document.documentElement.lang.startsWith('en') ||
    (typeof masarLanguage !== 'undefined' && masarLanguage === 'en');
  const t = (ar, english) => en ? english : ar;
  const auth = window.MasarAuthClient;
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
    info.textContent = t('تقدّمك محفوظ في هذا المتصفح ومشترك بين الحسابات التي تستخدمه. لا تتم مزامنته مع حساب Google.',
      'Progress stays in this browser and is shared across its accounts. It is not synced to your Google account.');
    const details = element('div', '', 'student-local-copy');
    const title = element('h2', t('تقدّمي الدراسي','Learning progress'));
    title.id = 'student-progress-title';
    local.setAttribute('aria-labelledby', title.id);
    details.append(title, info);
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

  let busy = false, pending = false, operation = '';
  let identity = '', draft = null, syncEditor = null;
  let redirecting = false, redirectTimer = null;
  function lock(value) {
    busy = value;
    root?.setAttribute('aria-busy', String(value));
    panel.querySelectorAll('button,input,select').forEach(n => { n.disabled = value; });
    syncEditor?.();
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
      try {
        location.assign(url);
        // Keep the button locked during navigation. If this document is still
        // active after the hand-off, release it so the user can retry.
        redirectTimer = window.setTimeout(() => {
          stopRedirect();
          feedback(t('تعذّر فتح صفحة تسجيل الدخول. حاول مجددًا.','Could not open sign-in. Try again.'), 'error');
          finish();
        }, 12000);
      } catch (error) {
        stopRedirect();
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
    return {card, heading, actions};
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
    identity = '';
    draft = null;
    syncEditor = null;
    status(state);
    if (!root) return;
    const title = state === 'guest' ? t('تصفّح كضيف','Browsing as a guest') :
      state === 'disabled' ? t('تسجيل الدخول معطّل','Sign-in is disabled') :
        t('تعذّر التحقّق من الجلسة','Session unavailable');
    const description = state === 'guest' ?
      t('سجّل الدخول لحفظ اسمك ولغة ملفك الشخصي.','Sign in to save your name and profile language.') :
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
      identity = '';
      draft = null;
      checking(true);
      try {
        const result = await auth.logout();
        if (result.revocation === 'unconfirmed') {
          await check(t('تعذّر تأكيد إنهاء الجلسة لدى المزوّد.','Provider sign-out could not be confirmed.'), 'warning');
        } else anonymous(result.status, t('تم تسجيل الخروج.','Signed out.'), 'success');
      } catch { await check(t('تعذّر تأكيد تسجيل الخروج.','Could not confirm sign-out.'), 'warning'); }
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

  function editor(card, profile, identityHeading) {
    let saved = profile;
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
      if (busy || !dirty()) return;
      if (invalid()) { name.focus(); return; }
      run('save', async () => {
        feedback(t('جارٍ حفظ الملف الشخصي…','Saving profile…'));
        const patch = values();
        patch.displayName = patch.displayName.trim();
        try {
          saved = await auth.updateProfile(identity, patch);
          draft = null;
          name.value = saved.displayName;
          locale.value = saved.locale;
          identityHeading.textContent = saved.displayName || t('طالب','Student');
          feedback(t('تم حفظ الملف الشخصي.','Profile saved.'), 'success');
        } catch (error) {
          if (error?.status !== 401) throw error;
          await check(t('لم يتم تأكيد صلاحية الجلسة أثناء الحفظ. لم تُحفظ التغييرات.','Session authorization could not be confirmed. Changes were not saved.'), 'warning');
        }
      });
    });
    card.append(form);
    syncEditor();
  }
  async function check(note = '', tone = 'info', preserveFeedback = false) {
    let session;
    const returned = callback;
    const previousState = badge.dataset.state;
    const previousId = identity;
    const previous = preserveFeedback && (previousState !== 'authenticated' || syncEditor !== null)
      ? {text:message.textContent, tone:message.dataset.tone} : null;

    try {
      session = await auth.getSession();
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
      anonymous('unavailable', note ? note + ' ' + problem(error) : problem(error), 'error');
      return;
    }
    status('authenticated');
    if (!root) return;
    const {id,email} = session.user;
    if (identity !== id) draft = null;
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
    panel.replaceChildren(view.card, card);
    lock(true);
    try {
      const profile = await auth.getProfile(id);
      view.heading.textContent = profile.displayName || t('طالب','Student');
      loading.remove();
      editor(card, profile, view.heading);
    } catch (error) {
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
    if (busy || redirecting) {
      // Coalesce repeated restoration events into one follow-up check;
      // a session may have changed even during the current request.
      pending = true;
      return;
    }
    run('check', () => check('', 'info', quiet), quiet);
  }
  feedback();
  checking();
  refresh();
  window.addEventListener('pagehide', () => {
    if (redirectTimer !== null) window.clearTimeout(redirectTimer);
    redirectTimer = null;
  });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    if (redirecting) {
      stopRedirect();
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
