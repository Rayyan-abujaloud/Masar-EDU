/* Phase 05.3 — authentication transport and contract. No DOM or browser storage. */
(function (root, factory) {
  'use strict';
  const exports = factory();
  if (typeof module === 'object' && module.exports) module.exports = exports;
  else {
    root.MasarAuthClient = exports.createClient();
    root.MasarLearningContract = exports.learningContract;
  }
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

  // Shared, transport-independent academic validation for the browser and local bridge.
  const academicText = Object.freeze({ university:120, major:120, bio:500, learningGoal:500 });
  const academicIntegers = Object.freeze({ academicYear:[1,10], weeklyGoalMinutes:[0,10080] });
  const academicEnums = Object.freeze({
    programmingLevel:['beginner','intermediate','advanced'],
    learningFormat:['reading','practice','visual','mixed'],
  });
  const studioLanguages = Object.freeze(['java','python','sql','javascript','typescript','html','css',
    'c','cpp','csharp','php','go']);
  const academicFields = Object.freeze([
    ...Object.keys(academicText), ...Object.keys(academicIntegers),
    ...Object.keys(academicEnums), 'preferredLanguages',
  ]);

  function normalizeAcademicPatch(value) {
    const fail = () => { throw new Error('Invalid academic profile update'); };
    if (!object(value)) fail();
    const keys = Object.keys(value);
    if (!keys.length || keys.some(key => !academicFields.includes(key))) fail();
    const patch = {};
    for (const key of keys) {
      const field = value[key];
      if (Object.hasOwn(academicText, key)) {
        if (field !== null && (typeof field !== 'string' || /\p{Cc}/u.test(field) ||
            [...field].length > academicText[key])) fail();
        patch[key] = field === null ? null : field.trim() || null;
      } else if (Object.hasOwn(academicIntegers, key)) {
        const [min,max] = academicIntegers[key];
        if (field !== null && (!Number.isInteger(field) || field < min || field > max)) fail();
        patch[key] = field;
      } else if (Object.hasOwn(academicEnums, key)) {
        if (field !== null && !academicEnums[key].includes(field)) fail();
        patch[key] = field;
      } else {
        if (!Array.isArray(field) || field.length > studioLanguages.length ||
            Array.from(field).some(item => !studioLanguages.includes(item))) fail();
        patch[key] = [...new Set(field)];
      }
    }
    return patch;
  }

  function projectAcademicDetails(data, expectedId) {
    if (!object(data) || !uuid(data.userId) ||
        (expectedId !== undefined && data.userId !== expectedId) ||
        !timestamp(data.createdAt) || !timestamp(data.updatedAt) ||
        academicFields.some(key => !Object.hasOwn(data,key))) invalid();
    const raw = Object.fromEntries(academicFields.map(key => [key,data[key]]));
    let normalized;
    try { normalized = normalizeAcademicPatch(raw); } catch { invalid(); }
    // The backend returns canonical values. Reject malformed or noncanonical replies.
    for (const key of academicFields) {
      if (key === 'preferredLanguages') {
        if (raw[key].length !== normalized[key].length ||
            raw[key].some((item,index) => item !== normalized[key][index])) invalid();
      } else if (raw[key] !== normalized[key]) invalid();
    }
    return {userId:data.userId, ...normalized, createdAt:data.createdAt, updatedAt:data.updatedAt};
  }

  // Fixed Phase 05.5 contract shared with the local bridge. No arbitrary paths,
  // fields, identities in payloads, or raw snapshots passed into storage.
  const learningLimit = 4096;
  const learningMaxRevision = 2147483647;
  const learningId = value => {
    if (typeof value !== 'string' || value.length !== 36 || !uuid(value)) throw new Error('Invalid learning identity');
    return value.toLowerCase();
  };
  const exact = (value, keys) => object(value) && Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
  const revision = value => Number.isInteger(value) && value >= 0 && value <= learningMaxRevision;
  function normalizeLearningPatch(value) {
    const fail = () => { throw new Error('Invalid learning progress update'); };
    if (!exact(value, ['baseRevision','changes']) || !revision(value.baseRevision) ||
        !Array.isArray(value.changes) || value.changes.length < 1 || value.changes.length > 15) fail();
    const seen = new Set();
    const changes = [];
    for (const item of value.changes) {
      if (!exact(item, ['kind','number','completed']) ||
          !['chapter','lab'].includes(item.kind) || !Number.isInteger(item.number) ||
          item.number < 1 || item.number > (item.kind === 'chapter' ? 7 : 8) ||
          typeof item.completed !== 'boolean' || (item.kind === 'lab' && !item.completed)) fail();
      const key = item.kind + ':' + item.number;
      if (seen.has(key)) fail();
      seen.add(key);
      changes.push({kind:item.kind,number:item.number,completed:item.completed});
    }
    return {baseRevision:value.baseRevision,changes};
  }
  function learningIds(value, maximum) {
    if (!Array.isArray(value) || value.length > maximum) invalid();
    const result = [];
    for (const n of value) {
      if (!Number.isInteger(n) || n < 1 || n > maximum || n <= (result.at(-1) ?? 0)) invalid();
      result.push(n);
    }
    return result;
  }
  function projectLearningSnapshot(data, expectedId, patch) {
    const id = learningId(expectedId);
    if (!exact(data, ['version','userId','revision','completedChapters','passedLabs']) ||
        data.version !== 1 || data.userId !== id || !revision(data.revision)) invalid();
    const completedChapters = learningIds(data.completedChapters, 7);
    const passedLabs = learningIds(data.passedLabs, 8);
    if (patch) {
      if (data.revision !== patch.baseRevision && data.revision !== patch.baseRevision + 1) invalid();
      for (const change of patch.changes) {
        if ((change.kind === 'chapter' ? completedChapters : passedLabs).includes(change.number) !== change.completed) invalid();
      }
    }
    return {version:1,userId:id,revision:data.revision,completedChapters,passedLabs};
  }
  // Limit actual response bytes, not just a possibly absent Content-Length.
  async function readLearningJson(response) {
    if (response.status !== 200 || !response.headers?.get('content-type')?.match(/^application\/json(?:\s*;|$)/i) ||
        !response.body?.getReader) invalid();
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', {fatal:true});
    let size = 0, text = '';
    try {
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > learningLimit) {
          await reader.cancel().catch(() => {});
          invalid();
        }
        text += decoder.decode(value, {stream:true});
      }
      text += decoder.decode();
      return JSON.parse(text);
    } catch {
      await reader.cancel().catch(() => {});
      invalid();
    } finally { reader.releaseLock(); }
  }

  function createClient(fetchImpl = (...args) => globalThis.fetch(...args)) {
    // Prevent a pending export from completing after this client starts logout.
    let logoutGeneration = 0;
    async function request(path, method = 'GET', body = {}, expectedUser, externalSignal) {
      const timeout = AbortSignal.timeout(12000);
      const options = {method, credentials:'same-origin', cache:'no-store',
        redirect:'error', signal:externalSignal ? AbortSignal.any([timeout,externalSignal]) : timeout};
      if (method !== 'GET') {
        options.headers = {'Content-Type':'application/json','X-Masar-Auth':'1'};
        options.body = JSON.stringify(body);
      }
      if (expectedUser !== undefined) {
        options.headers = {...options.headers, 'X-Masar-Expected-User':expectedUser};
        if (options.body && new TextEncoder().encode(options.body).length > learningLimit) {
          throw new Error('Invalid learning progress update');
        }
      }
      let response;
      try { response = await fetchImpl(base + path, options); }
      catch { throw new Error('Authentication service unavailable'); }
      if (!response.ok) throw Object.assign(new Error('Authentication request failed'), {status:response.status});
      if (expectedUser !== undefined) return readLearningJson(response);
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
      async logout() {
        logoutGeneration++;
        return logout(await request('logout', 'POST'));
      },
      async getProfile(id) {
        requireIdentity(id);
        return profile(await request('profile'), id);
      },
      async updateProfile(id, patch) {
        requireIdentity(id);
        return profile(await request('profile', 'PATCH', normalizePatch(patch)), id);
      },
      async getProfileDetails(id) {
        requireIdentity(id);
        return projectAcademicDetails((await request('profile/details')).details, id);
      },
      async updateProfileDetails(id, patch) {
        requireIdentity(id);
        return projectAcademicDetails((await request('profile/details', 'PATCH', normalizeAcademicPatch(patch))).details, id);
      },
      async getLearningProgress(id, signal) {
        const expected = learningId(id), generation = logoutGeneration;
        const data = await request('learning/progress', 'GET', undefined, expected, signal);
        if (generation !== logoutGeneration || signal?.aborted) throw new Error('Account session changed');
        return projectLearningSnapshot(data, expected);
      },
      async updateLearningProgress(id, input, signal) {
        const expected = learningId(id), generation = logoutGeneration;
        const patch = normalizeLearningPatch(input);
        const data = await request('learning/progress', 'PATCH', patch, expected, signal);
        if (generation !== logoutGeneration || signal?.aborted) throw new Error('Account session changed');
        return projectLearningSnapshot(data, expected, patch);
      },
      async exportAccountData(id) {
        requireIdentity(id);
        const generation = logoutGeneration;
        const check = async () => {
          const current = session(await request('session'));
          if (generation !== logoutGeneration || current.status !== 'authenticated' ||
              current.user.id !== id) throw new Error('Account session changed');
          return current.user;
        };
        const initial = await check();
        const [basic, details] = await Promise.all([
          request('profile').then(data => profile(data,id)),
          request('profile/details').then(data => projectAcademicDetails(data.details,id)),
        ]);
        const verified = await check();
        if (initial.email !== verified.email || generation !== logoutGeneration) {
          throw new Error('Account session changed');
        }
        // Account-only export, not a backup or an atomic database snapshot.
        return {
          format:'masar-student-account-v1', exportedAt:new Date().toISOString(),
          identity:{id:verified.id,email:verified.email}, profile:basic, details,
        };
      },
    });
  }
  return Object.freeze({ createClient, academicContract:Object.freeze({
    normalizePatch:normalizeAcademicPatch, projectDetails:projectAcademicDetails,
  }), learningContract:Object.freeze({
    maxBytes:learningLimit, maxRevision:learningMaxRevision, canonicalId:learningId,
    isRevision:revision, normalizePatch:normalizeLearningPatch, projectSnapshot:projectLearningSnapshot,
  }) });
});
