'use strict';

(() => {
  const key = 'masar-study-time-v1';
  const dailyKey = 'masar-study-daily-v2';
  function recordDaily(elapsed, endDate = new Date()) {
    let data;
    try { data = JSON.parse(localStorage.getItem(dailyKey)||'{}'); } catch { data = {}; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
    const keyFor = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    let end = endDate.getTime(), start = end-elapsed;
    while(start<end) {
      const day=new Date(start), next=new Date(day.getFullYear(),day.getMonth(),day.getDate()+1).getTime();
      const part=Math.min(end,next)-start, key=keyFor(day);
      const old=Number(data[key]); data[key]=(Number.isFinite(old)&&old>=0?old:0)+part; start+=part;
    }
    const cutoff=new Date(endDate.getFullYear(),endDate.getMonth(),endDate.getDate()-30);
    for(const day of Object.keys(data)) if(day<keyFor(cutoff)) delete data[day];
    localStorage.setItem(dailyKey,JSON.stringify(data));
  }
  const idleAfter = 120000;
  const interval = 10000;
  const studying = /^\/(?:chapters\/[1-7]|labs\/[1-8])\/$/.test(location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/'));
  const displays = [...document.querySelectorAll('[data-study-time]')];

  function readTime() {
    try {
      const value = Number(localStorage.getItem(key));
      return Number.isSafeInteger(value) && value >= 0 ? value : 0;
    } catch { return 0; }
  }

  function displayTime() {
    if (!displays.length) return;
    const milliseconds = readTime();
    const minutes = Math.floor(milliseconds / 60000);
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const text = ui(
      hours ? hours + ' س' + (rest ? ' و' + rest + ' د' : '') : minutes ? minutes + ' د' : milliseconds ? 'أقل من دقيقة' : '0 د',
      hours ? hours + ' h' + (rest ? ' ' + rest + ' min' : '') : milliseconds && !minutes ? 'Under a minute' : minutes + ' min'
    );
    for (const node of displays) node.textContent = text;
  }

  displayTime();
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) displayTime(); });
  window.addEventListener('pageshow', displayTime);
  if (!studying) return;

  let lastActivity = performance.now();
  let since = document.visibilityState === 'visible' && document.hasFocus() ? lastActivity : null;
  const foreground = () => document.visibilityState === 'visible' && document.hasFocus();

  function commit(now = performance.now()) {
    if (since === null) return;
    const end = Math.min(now, lastActivity + idleAfter);
    const elapsed = Math.floor(Math.max(0, end - since));
    if (elapsed) {
      try { localStorage.setItem(key, String(readTime() + elapsed)); recordDaily(elapsed,new Date(Date.now()-(now-end))); } catch { /* Tracking is optional without browser storage. */ }
      since = end;
    }
    if (now >= lastActivity + idleAfter) since = null;
  }

  function stop() {
    commit();
    since = null;
  }

  function activate() {
    if (!foreground()) return;
    const now = performance.now();
    if (since === null || now >= lastActivity + idleAfter) {
      commit(now);
      since = now;
    }
    lastActivity = now;
  }

  for (const type of ['pointerdown', 'pointermove', 'keydown', 'scroll']) {
    window.addEventListener(type, activate, {passive:true});
  }
  setInterval(() => { if (foreground()) commit(); else stop(); }, interval);
  window.addEventListener('focus', activate);
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => { if (event.persisted) activate(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stop();
    else activate();
  });
})();

