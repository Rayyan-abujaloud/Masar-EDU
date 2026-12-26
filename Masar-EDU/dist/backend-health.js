/* Phase 05.1 — UI for the actual system endpoints, isolated from learning state. */
(function () {
  'use strict';
  const api = window.MasarBackend;
  if (!api) return;
  const en = typeof masarLanguage !== 'undefined' && masarLanguage === 'en';
  const t = (ar, eng) => en ? eng : ar;
  const badge = document.querySelector('[data-backend-indicator]');
  const root = document.querySelector('#backend-health');
  const databaseBadge = document.querySelector('[data-database-indicator]');
  if (!badge && !databaseBadge && !root) return;
  const databaseLabels = {
    disabled: t('غير مفعّلة','Disabled'),
    checking: t('جارٍ الفحص','Checking'),
    ready: t('متصلة','Ready'),
    unavailable: t('غير متاحة','Unavailable'),
    unknown: t('غير مؤكدة','Unknown')
  };
  let databasePanel, databaseResult, databaseDetail;
  const databaseDescriptions = {
    disabled: t('تكامل قاعدة البيانات غير مفعّل.','Database integration is disabled.'),
    checking: t('جارٍ التحقق من الجاهزية.','Checking database readiness.'),
    ready: t('قاعدة البيانات جاهزة.','Database is ready.'),
    unavailable: t('قاعدة البيانات غير متاحة.','Database is currently unavailable.'),
    unknown: t('تعذّر التحقق من الحالة.','Database status could not be verified.')
  };
  // Static hosting is supported too; a missing local API is shown as local mode.
  const labels = {connecting:t('جارٍ الفحص','Checking'), connected:t('متصل','Connected'), degraded:t('اتصال جزئي','Degraded'), disconnected:t('وضع محلي','Local mode'), reconnecting:t('إعادة الاتصال','Reconnecting')};
  const messages = {NETWORK_ERROR:t('تعذّر الوصول إلى الخدمة.','Could not reach the service.'),TIMEOUT:t('انتهت مهلة الطلب.','Request timed out.'),BACKEND_UNAVAILABLE:t('الخادم المحلي غير متاح.','Local backend is unavailable.'),UNAVAILABLE:t('الخدمة غير متاحة.','Service unavailable.'),NOT_FOUND:t('مسار API غير متاح في بيئة التشغيل الحالية.','API route is unavailable in this environment.'),RATE_LIMITED:t('طلبات كثيرة؛ حاول لاحقًا.','Too many requests; try again later.'),FORBIDDEN:t('الوصول مرفوض.','Access denied.'),HTTP_ERROR:t('أعاد الخادم خطأ.','The server returned an error.'),INVALID_RESPONSE:t('استجابة غير متوافقة مع عقد API.','Response does not match the API contract.'),CANCELLED:t('أُلغي الطلب.','Request cancelled.')};
  const names = {live:t('استجابة العملية','Liveness'),ready:t('جاهزية التطبيق','Readiness'),status:t('حالة النظام','System status'),version:t('الإصدار','Version'),capabilities:t('الإمكانات','Capabilities')};
  const capLabels = {backend:t('الخادم الأساسي','Backend foundation'),database:t('قاعدة البيانات','Database'),authentication:t('المصادقة','Authentication'),cloudSync:t('مزامنة الفصول والمختبرات (تجريبية)','Chapter and lab sync (pilot)'),remoteExecution:t('التنفيذ عبر الخادم الجديد','Remote execution (new backend)')};
  const node = (tag, cls, content) => {const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el;};
  const date = v => v === null ? '—' : new Date(v).toLocaleTimeString(en?'en-GB':'ar-JO',{hour:'2-digit',minute:'2-digit',second:'2-digit',numberingSystem:'latn'});
  const setText = (el, value) => {if(el.textContent!==value)el.textContent=value;};
  function uptime(s) {if(!Number.isSafeInteger(s))return '—';const h=Math.floor(s/3600), m=Math.floor(s%3600/60);return `${h}h ${m}m ${s%60}s`;}
  let banner, statusText, refreshBtn, checked, success, metrics={}, rows={}, caps={};
  if(root) {
    root.dir=en?'ltr':'rtl'; root.lang=en?'en':'ar';
    const head=node('header','bh-head'), intro=node('div');
    intro.append(node('p','bh-kicker','MASAR EDU / DEVELOPER CENTER'),node('h1','',t('حالة النظام','System Health')),node('p','bh-muted',t('فحص اتصال الواجهة بالخادم المحلي. هذه الصفحة للتشخيص ولا تتطلب حسابًا.','Inspect the connection to the local backend. This diagnostic page does not require an account.')));
    refreshBtn=node('button','button alt bh-refresh',t('تحديث الفحص','Refresh checks'));refreshBtn.type='button';head.append(intro,refreshBtn);root.append(head);
    banner=node('div','bh-banner');banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');statusText=node('strong');banner.append(statusText,node('p','bh-muted'));root.append(banner);
    const summary=node('div','bh-metrics');
    for(const [key,label] of Object.entries({version:t('إصدار الخادم','Backend version'),api:t('إصدار API','API version'),latency:t('زمن طلب الحالة','Status request latency'),uptime:t('مدة تشغيل الخادم','Server uptime')})) {
      const card=node('section','bh-metric');metrics[key]=node('bdi','bh-value','—');metrics[key].dir='ltr';card.append(node('span','bh-muted',label),metrics[key]);summary.append(card);
    }
    root.append(summary);
    databasePanel = node('section','bh-panel bh-database-panel');
    databasePanel.id = 'database-status';
    databasePanel.setAttribute('role','status');
    databasePanel.setAttribute('aria-live','polite');
    const databaseLine = node('div','bh-line');
    databaseResult = node('strong','bh-database-result','\u2014');
    databaseLine.append(
      node('h2','',t('حالة قاعدة البيانات','Database Status')),
      databaseResult
    );
    databaseDetail = node('p','bh-muted bh-database-detail');
    databasePanel.append(databaseLine, databaseDetail);
    root.append(databasePanel);
    const stamps=node('div','bh-stamps');checked=node('bdi','','—');success=node('bdi','','—');checked.dir=success.dir='ltr';for(const [label,el] of [[t('آخر فحص','Last checked'),checked],[t('آخر فحص كامل ناجح','Last fully successful check'),success]]){const p=node('span');p.append(node('span','bh-muted',label+': '),el);stamps.append(p);}root.append(stamps);
    const grid=node('div','bh-grid'), panel=node('section','bh-panel'), capPanel=node('section','bh-panel');
    panel.append(node('h2','',t('فحوصات API','API checks')),node('p','bh-muted',t('خمس نقاط اتصال حقيقية عبر جسر المنصة.','Five real endpoints through the platform bridge.')));
    const list=node('ul','bh-list');for(const [key,path] of Object.entries(api.routes)){
      const li=node('li','bh-route'), top=node('div','bh-line'), label=node('strong','',names[key]), result=node('bdi','bh-result','—'), route=node('code','bh-path',path), detail=node('p','bh-detail');route.dir='ltr';result.dir='ltr';top.append(label,result);li.append(top,route,detail);list.append(li);rows[key]={li,result,detail};
    }panel.append(list);
    capPanel.append(node('h2','',t('إمكانات الخادم','Backend capabilities')),node('p','bh-muted',t('القيم المعلنة من الخادم، وليست حالة الأنظمة التعليمية المحلية.','Reported by the backend; not the status of local learning features.')));
    const capList=node('ul','bh-list');for(const key of api.capabilities){const li=node('li','bh-line bh-cap');const result=node('span','bh-result','—');li.append(node('span','',capLabels[key]),result);capList.append(li);caps[key]=result;}capPanel.append(capList);
    const note=node('div','bh-note');note.append(node('strong','',t('التعلم المحلي مستقل','Local learning is independent')),node('p','',t('تعطل الخادم الجديد لا يوقف الدروس أو الامتحانات المحلية أو البيانات المحفوظة في المتصفح. تشغيل الشيفرة عبر Docker يحتاج Runner الخاص به. المزامنة التجريبية تخص علامات إكمال فصول Java واجتياز مختبراتها فقط.','A backend outage does not stop local lessons, exams or browser-stored data. Docker code execution still needs its own runner. The sync pilot covers Java chapter completion and lab passes only.')));capPanel.append(note);grid.append(panel,capPanel);root.append(grid);
  }
  function render(s) {
    const databaseState = api.resolveDatabaseState(s);
    const databaseLabel = databaseLabels[databaseState];
    if (databaseBadge) {
      databaseBadge.dataset.state = databaseState;
      setText(databaseBadge.querySelector('[data-database-label]'), databaseLabel);
      const accessibleLabel = t('قاعدة البيانات: ','Database: ') + databaseLabel;
      databaseBadge.setAttribute('aria-label', accessibleLabel);
      databaseBadge.title = accessibleLabel;
    }
    if (databasePanel) {
      databasePanel.dataset.state = databaseState;
      setText(databaseResult, databaseLabel);
      setText(databaseDetail, databaseDescriptions[databaseState]);
    }
    if(badge){badge.dataset.state=s.state;const label=labels[s.state];setText(badge.querySelector('[data-backend-label]'),label);badge.setAttribute('aria-label',t('حالة النظام: ','System Health: ')+label);badge.title=t('حالة النظام: ','System Health: ')+label;}
    if(!root)return;
    root.dataset.state=s.state;banner.dataset.state=s.state;setText(statusText,labels[s.state]);
    const explanation={connecting:t('جارٍ التحقق من الاتصال.','Checking the connection.'),connected:t('جميع فحوصات API ناجحة.','All API checks passed.'),degraded:t('بعض الفحوصات لم تنجح؛ راجع التفاصيل أدناه.','Some checks did not pass; inspect the details below.'),disconnected:t('الخادم غير متاح؛ يمكنك متابعة التعلم المحلي.','Backend unavailable; you can continue local learning.'),reconnecting:t('جارٍ إعادة فحص الاتصال.','Checking the connection again.')};
    setText(banner.querySelector('p'),s.checking&&s.lastChecked!==null&&Object.keys(s.results).length?t('جارٍ الفحص؛ القيم المعروضة من الفحص السابق.','Checking; displayed values are from the previous check.'):explanation[s.state]);
    refreshBtn.setAttribute('aria-disabled',String(s.checking));setText(refreshBtn,s.checking?t('جارٍ الفحص…','Checking…'):t('تحديث الفحص','Refresh checks'));
    const value=k=>s.results[k]?.ok?s.results[k].value:null;
    const version=value('version'), stat=value('status'), capability=value('capabilities');
    metrics.version.textContent=version?.data.version??'—';metrics.api.textContent=stat?.data.apiVersion??version?.data.apiVersion??'—';metrics.latency.textContent=stat?`${stat.latencyMs} ms`:'—';metrics.uptime.textContent=uptime(stat?.data.uptimeSeconds);
    checked.textContent=date(s.lastChecked);success.textContent=date(s.lastSuccess);
    for(const [k,r] of Object.entries(rows)){
      const entry=s.results[k], v=value(k);r.li.dataset.result=!entry?'unknown':v?.status===200?'ok':'fail';r.result.textContent=v?`${v.status} · ${v.latencyMs} ms`:entry?.error?.status?`HTTP ${entry.error.status}`:entry?'—':'…';
      r.detail.replaceChildren();if(v&&k==='ready')r.detail.append(document.createTextNode(v.status===200?t('التطبيق جاهز.','Application is ready.'):t('التطبيق غير جاهز.','Application is not ready.')));
      if(entry&&!v)r.detail.append(document.createTextNode(messages[entry.error.code]||t('تعذّر إتمام الفحص.','Check failed.')));
      const id=v?.requestId||entry?.error?.requestId;if(id&&(entry&&!v||v?.status===503)){const code=node('code','bh-id',`Request ID: ${id}`);code.dir='ltr';r.detail.append(code);}
    }
    for(const [k,el] of Object.entries(caps)){const v=capability?.data[k];el.dataset.result=v===true?'ok':v===false?'off':'unknown';el.textContent=k==='database'
        ? (v===true?t('مفعّلة','Configured'):v===false?t('غير مفعّلة','Not configured'):'—')
        : k==='cloudSync'
        ? (v===true?t('متاحة','Available'):v===false?t('غير متاحة','Not available'):'—')
        : v===true?t('متاح','Available'):v===false?t('غير مفعّل','Not implemented'):'—';}
  }
  const monitor=api.createMonitor({full:!!root,onChange:render});
  refreshBtn?.addEventListener('click',()=>{if(!monitor.getSnapshot().checking)monitor.refresh();});
  const sync=()=>{if(document.visibilityState==='hidden')monitor.stop();else monitor.start();};
  document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',()=>monitor.stop());window.addEventListener('pageshow',sync);window.addEventListener('online',()=>monitor.refresh());window.addEventListener('offline',()=>monitor.refresh());
  sync();
})();
