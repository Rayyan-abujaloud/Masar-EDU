'use strict';
{
  const key = 'masar-course-notices-read-v1';
  const courses = (window.courseCatalog || []).filter(item => item.released);
  const noticeNav = document.querySelector('[href="/notifications/"]');
  const counter = noticeNav.querySelector('[data-unread]');
  const items = document.querySelectorAll('[data-release]');
  const clear = document.querySelector('[data-release-clear]');
  const status = document.querySelector('[data-release-status]');
  let read = loadRead();

  function loadRead() {
    try {
      const values = JSON.parse(localStorage.getItem(key) || '[]');
      return new Set(Array.isArray(values) ? values.filter(value => typeof value === 'string') : []);
    } catch {
      return new Set();
    }
  }

  function refreshNotices() {
    const unread = courses.filter(course => !read.has(course.url)).length;
    counter.hidden = unread === 0;
    counter.textContent = String(unread);
    noticeNav.setAttribute('aria-label', unread
      ? ui('الإشعارات، غير مقروء: ' + unread, 'Notifications, unread: ' + unread)
      : ui('الإشعارات', 'Notifications'));
    items.forEach(item => {
      item.querySelector('[data-release-unread]').hidden = read.has(item.dataset.release);
    });
    if (clear) clear.hidden = unread === 0;
  }

  function markRead(paths) {
    for (const path of loadRead()) read.add(path);
    for (const path of paths) read.add(path);
    try { localStorage.setItem(key, JSON.stringify([...read])); } catch { /* Keep the page state. */ }
    refreshNotices();
  }

  items.forEach(item => {
    item.querySelector('[data-release-link]').addEventListener('click', () => markRead([item.dataset.release]));
  });
  clear?.addEventListener('click', () => {
    markRead(courses.map(course => course.url));
    status.textContent = ui('تم تحديد جميع الإشعارات كمقروءة.', 'All notifications marked as read.');
    status.hidden = false;
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      read = loadRead();
      refreshNotices();
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      read = loadRead();
      refreshNotices();
    }
  });
  refreshNotices();
}
