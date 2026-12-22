/* Phase 05.3 — authentication transport and contract. No DOM or browser storage. */
(function (root, factory) {
  'use strict';
  const createClient = factory();
  if (typeof module === 'object' && module.exports) module.exports = { createClient };
  else root.MasarAuthClient = createClient();
})(globalThis, function () {
  'use strict';

  const base = '/api/v1/auth/';
  const callback = 'http://127.0.0.1:5500/api/v1/auth/callback';
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
  const email = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(value);
  const name = value => typeof value === 'string' && [...value].length <= 80 && !/\p{Cc}/u.test(value);
  const language = value => ['ar', 'en'].includes(value);
  const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
  const invalid = () => { throw new Error('Invalid authentication response'); };

  function session(data) {
    if (['guest', 'disabled'].includes(data.status)) return {status:data.status};
    if (data.status !== 'authenticated' || !object(data.user) ||
        !uuid(data.user.id) || !email(data.user.email)) invalid();
    return {status:'authenticated', user:{id:data.user.id, email:data.user.email}};
  }

  function profile(data, id) {
    const p = data.profile;
    if (!object(p) || p.userId !== id || !uuid(p.userId) ||
        p.role !== 'student' || !name(p.displayName) || !language(p.locale) ||
        !timestamp(p.createdAt) || !timestamp(p.updatedAt)) invalid();
    return {userId:p.userId, displayName:p.displayName, locale:p.locale,
      role:p.role, createdAt:p.createdAt, updatedAt:p.updatedAt};
  }

  function authorization(data) {
    if (typeof data.authorizationUrl !== 'string' || data.authorizationUrl.length > 8192) invalid();
    let url;
    try { url = new URL(data.authorizationUrl); } catch { invalid(); }
    const params = url.searchParams;
    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url.origin) ||
        url.username || url.password || url.hash || url.pathname !== '/auth/v1/authorize' ||
        params.getAll('provider').length !== 1 || params.get('provider') !== 'google' ||
        params.getAll('redirect_to').length !== 1 || params.get('redirect_to') !== callback) invalid();
    return url.href;
  }

  function logout(data) {
    if (!['guest', 'disabled'].includes(data.status) ||
        !['confirmed', 'unconfirmed', 'not_applicable'].includes(data.revocation)) invalid();
    return {status:data.status, revocation:data.revocation};
  }

  function normalizePatch(value) {
    if (!object(value)) throw new Error('Invalid profile update');
    const keys = Object.keys(value);
    if (!keys.length || keys.some(key => !['displayName', 'locale'].includes(key))) {
      throw new Error('Invalid profile update');
    }
    const result = {};
    if (keys.includes('displayName')) {
      const raw = value.displayName;
      if (typeof raw !== 'string' || /\p{Cc}/u.test(raw) || !name(raw.trim())) throw new Error('Invalid profile update');
      result.displayName = raw.trim();
    }
    if (keys.includes('locale')) {
      if (!language(value.locale)) throw new Error('Invalid profile update');
      result.locale = value.locale;
    }
    return result;
  }

  return function createClient(fetchImpl = (...args) => globalThis.fetch(...args)) {
    async function request(path, method = 'GET', body = {}) {
      const options = {method, credentials:'same-origin', cache:'no-store',
        redirect:'error', signal:AbortSignal.timeout(12000)};
      if (method !== 'GET') {
        options.headers = {'Content-Type':'application/json','X-Masar-Auth':'1'};
        options.body = JSON.stringify(body);
      }
      let response;
      try { response = await fetchImpl(base + path, options); }
      catch { throw new Error('Authentication service unavailable'); }
      if (!response.ok) throw Object.assign(new Error('Authentication request failed'), {status:response.status});
      let data;
      try { data = await response.json(); } catch { invalid(); }
      if (!object(data)) invalid();
      return data;
    }
    function requireIdentity(id) {
      if (!uuid(id)) throw new Error('Invalid profile identity');
    }
    return Object.freeze({
      async getSession() { return session(await request('session')); },
      async startGoogle() { return authorization(await request('google/start', 'POST')); },
      async logout() { return logout(await request('logout', 'POST')); },
      async getProfile(id) {
        requireIdentity(id);
        return profile(await request('profile'), id);
      },
      async updateProfile(id, patch) {
        requireIdentity(id);
        return profile(await request('profile', 'PATCH', normalizePatch(patch)), id);
      },
    });
  };
});
