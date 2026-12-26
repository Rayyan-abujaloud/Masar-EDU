'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  createAuthBridge,
} = require('../auth-bridge.cjs');

const PATH = '/api/v1/auth';
const ORIGIN = 'http://127.0.0.1:5500';

const ATTEMPT = 'a'.repeat(64);
const SESSION = 'b'.repeat(64);

const authorizationUrl =
  'https://abcdefghijklmnopqrst.supabase.co' +
  '/auth/v1/authorize?provider=google&redirect_to=' +
  encodeURIComponent(`${ORIGIN}${PATH}/callback`);

const mutationHeaders = {
  origin: ORIGIN,
  'content-type': 'application/json',
  'x-masar-auth': '1',
};

async function listen(t, handler) {
  const server = http.createServer(handler);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));

  return server.address().port;
}

async function gateway(t, port, options = {}) {
  const bridge = createAuthBridge({
    port,
    ...options,
  });

  const gatewayPort = await listen(t, (req, res) => {
    const pathname = decodeURIComponent(
      new URL(req.url, ORIGIN).pathname
    );

    if (!bridge(req, res, pathname)) {
      res.writeHead(200);
      res.end('legacy');
    }
  });

  return `http://127.0.0.1:${gatewayPort}`;
}

function json(res, status, data, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json',
    ...headers,
  });

  res.end(JSON.stringify(data));
}

function post(base, path, options = {}) {
  return fetch(base + PATH + path, {
    method: 'POST',
    headers: {
      ...mutationHeaders,
      ...options.headers,
    },
    body: options.body ?? '{}',
    redirect: 'manual',
  });
}

test('unknown authentication routes are blocked while legacy routes remain available', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 500, {});
    assert.fail('Unexpected upstream request');
  });

  const base = await gateway(t, port);

  assert.equal(
    await (await fetch(base + '/studio/')).text(),
    'legacy'
  );

  assert.equal(
    (await fetch(base + PATH + '/unknown')).status,
    404
  );
});

test('OAuth start forwards only trusted headers and permitted cookies', async t => {
  let received;

  const port = await listen(t, async (req, res) => {
    let body = '';

    for await (const chunk of req) {
      body += chunk;
    }

    received = {
      url: req.url,
      method: req.method,
      headers: req.headers,
      body,
    };

    json(res, 200, {
      authorizationUrl,
      unexpected: 'private-value',
    }, {
      'set-cookie': [
        `masar_auth_attempt=${ATTEMPT}; Domain=example.invalid`,
        'unrelated_cookie=private-value',
      ],
    });
  });

  const base = await gateway(t, port);

  const response = await post(
    base,
    '/google/start',
    {
      headers: {
        authorization: 'Bearer private-value',
        cookie:
          `masar_auth_attempt=${ATTEMPT}; ` +
          `masar_auth_session=${SESSION}; ` +
          'unrelated_cookie=private-value',
      },
    }
  );

  assert.equal(response.status, 200);

  assert.deepEqual(await response.json(), {
    authorizationUrl,
  });

  assert.equal(
    received.url,
    PATH + '/google/start'
  );

  assert.equal(received.method, 'POST');
  assert.equal(received.body, '{}');
  assert.equal(received.headers.origin, ORIGIN);
  assert.equal(received.headers['x-masar-auth'], '1');

  assert.equal(
    received.headers.cookie,
    `masar_auth_attempt=${ATTEMPT}`
  );

  assert.equal(
    received.headers.authorization,
    undefined
  );

  const cookies = response.headers.get('set-cookie');

  assert.match(cookies, /HttpOnly/i);
  assert.match(cookies, /SameSite=Lax/i);
  assert.match(cookies, /Max-Age=300/i);
  assert.match(cookies, /Path=\/api\/v1\/auth/i);

  assert.doesNotMatch(
    cookies,
    /Domain=|unrelated_cookie|private-value/i
  );
});

test('mutation requests reject foreign origins, missing headers and invalid methods', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 500, {});
    assert.fail('Unexpected upstream request');
  });

  const base = await gateway(t, port);

  assert.equal(
    (await post(base, '/google/start', {
      headers: {
        origin: 'https://example.invalid',
      },
    })).status,
    403
  );

  assert.equal(
    (await post(base, '/logout', {
      headers: {
        'x-masar-auth': '0',
      },
    })).status,
    403
  );

  assert.equal(
    (await fetch(base + PATH + '/google/start', {
      method: 'POST',
      body: '{}',
    })).status,
    403
  );

  assert.equal(
    (await post(base, '/logout', {
      headers: {
        'content-type': 'text/plain',
      },
    })).status,
    415
  );

  assert.equal(
    (await fetch(base + PATH + '/google/start')).status,
    405
  );
});

test('unexpected queries, bodies and duplicate cookies are rejected', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 500, {});
    assert.fail('Unexpected upstream request');
  });

  const base = await gateway(t, port);

  assert.equal(
    (await post(base, '/google/start?next=bad')).status,
    400
  );

  assert.equal(
    (await post(base, '/google/start', {
      body: '{"unexpected":true}',
    })).status,
    400
  );

  assert.equal(
    (await post(base, '/google/start', {
      body: JSON.stringify({
        large: 'x'.repeat(2000),
      }),
    })).status,
    400
  );

  assert.equal(
    (await fetch(base + PATH + '/session', {
      headers: {
        cookie:
          `masar_auth_session=${SESSION}; ` +
          `masar_auth_session=${ATTEMPT}`,
      },
    })).status,
    400
  );
});

test('valid callback forwards authorized parameters and protected session cookie', async t => {
  let received;

  const port = await listen(t, (req, res) => {
    received = {
      url: req.url,
      cookie: req.headers.cookie,
    };

    res.writeHead(303, {
      location: '/account/?auth=success',
      'set-cookie': [
        'masar_auth_attempt=; Max-Age=0',
        `masar_auth_session=${SESSION}`,
      ],
    });

    res.end();
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/callback?code=valid-code',
    {
      redirect: 'manual',
      headers: {
        cookie:
          `masar_auth_attempt=${ATTEMPT}; other=x`,
      },
    }
  );

  assert.equal(response.status, 303);

  assert.equal(
    response.headers.get('location'),
    '/account/?auth=success'
  );

  assert.equal(
    received.url,
    PATH + '/callback?code=valid-code'
  );

  assert.equal(
    received.cookie,
    `masar_auth_attempt=${ATTEMPT}`
  );

  const cookies = response.headers.get('set-cookie');

  assert.match(cookies, /masar_auth_attempt=; Max-Age=0/i);
  assert.match(cookies, /masar_auth_session=b{64}/i);
  assert.match(cookies, /Max-Age=28800/i);

  assert.equal(
    response.headers.get('referrer-policy'),
    'no-referrer'
  );
});

test('callback rejects duplicate and unapproved parameters', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 500, {});
    assert.fail('Unexpected upstream request');
  });

  const base = await gateway(t, port);

  for (const query of [
    'code=a&code=b',
    'code=a&next=https://example.invalid',
    'code=%00',
    'code=%GG',
  ]) {
    const response = await fetch(
      base + PATH + '/callback?' + query,
      { redirect: 'manual' }
    );

    assert.equal(response.status, 400);
  }
});

test('unsafe callback redirects are blocked', async t => {
  const port = await listen(t, (_req, res) => {
    res.writeHead(303, {
      location: 'https://example.invalid',
      'set-cookie': `masar_auth_session=${SESSION}`,
    });
    res.end();
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/callback?code=a',
    { redirect: 'manual' }
  );

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('unsafe authorization URLs are blocked', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 200, {
      authorizationUrl: 'https://example.invalid',
    }, {
      'set-cookie': `masar_auth_attempt=${ATTEMPT}`,
    });
  });

  const base = await gateway(t, port);

  const response = await post(
    base,
    '/google/start'
  );

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('session and logout expose only approved response fields', async t => {
  const port = await listen(t, (req, res) => {
    if (req.url.endsWith('/session')) {
      return json(res, 200, {
        status: 'authenticated',
        user: {
          id: 'student-id',
          email: 'student@example.com',
          refreshToken: 'private-token',
        },
        accessToken: 'private-token',
      });
    }

    json(res, 200, {
      status: 'guest',
      revocation: 'confirmed',
      privateData: 'private-token',
    }, {
      'set-cookie': 'masar_auth_session=; Max-Age=0',
    });
  });

  const base = await gateway(t, port);

  const session = await fetch(
    base + PATH + '/session'
  );

  assert.deepEqual(await session.json(), {
    status: 'authenticated',
    user: {
      id: 'student-id',
      email: 'student@example.com',
    },
  });

  const logout = await post(
    base,
    '/logout'
  );

  assert.deepEqual(await logout.json(), {
    status: 'guest',
    revocation: 'confirmed',
  });

  assert.match(
    logout.headers.get('set-cookie'),
    /masar_auth_session=; Max-Age=0/i
  );
});

test('upstream errors are sanitized and are not converted to guest mode', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 503, {
      error: {
        message: 'private upstream details',
      },
    });
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/session'
  );

  assert.equal(response.status, 503);

  const body = await response.text();

  assert.doesNotMatch(body, /private upstream details/);
  assert.doesNotMatch(body, /"status":"guest"/);
});

test('timeout, oversized and invalid responses fail safely', async t => {
  let mode = 'timeout';

  const port = await listen(t, (_req, res) => {
    if (mode === 'timeout') return;

    res.writeHead(200, {
      'content-type': 'application/json',
    });

    res.end(
      mode === 'large'
        ? 'x'.repeat(500)
        : 'not-json'
    );
  });

  const base = await gateway(t, port, {
    timeoutMs: 300,
    maxBytes: 128,
  });

  for (const value of [
    'timeout',
    'large',
    'invalid',
  ]) {
    mode = value;

    const response = await fetch(
      base + PATH + '/session'
    );

    assert.equal(response.status, 503);
  }
});

test('backend outage does not interrupt local learning routes', async t => {
  const server = http.createServer();

  await new Promise(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = server.address().port;

  await new Promise(resolve => {
    server.close(resolve);
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/session'
  );

  assert.equal(response.status, 503);

  assert.equal(
    (await response.json()).error.code,
    'BACKEND_UNAVAILABLE'
  );

  assert.equal(
    await (await fetch(base + '/')).text(),
    'legacy'
  );
});

const profileFixture = {
  userId: '11111111-2222-4333-8444-555555555555',
  displayName: 'Test Student',
  locale: 'ar',
  role: 'student',
  createdAt: '2026-12-21T00:00:00.000Z',
  updatedAt: '2026-12-21T00:00:00.000Z',
};

test('profile GET forwards only session cookie and approved response fields', async t => {
  let received;

  const port = await listen(t, (req, res) => {
    received = req.headers;

    json(res, 200, {
      profile: {
        ...profileFixture,
        privateData: 'private-value',
      },
    });
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/profile',
    {
      headers: {
        cookie:
          `masar_auth_attempt=${ATTEMPT}; ` +
          `masar_auth_session=${SESSION}; other=x`,
      },
    }
  );

  assert.equal(response.status, 200);

  assert.deepEqual(await response.json(), {
    profile: profileFixture,
  });

  assert.equal(
    received.cookie,
    `masar_auth_session=${SESSION}`
  );
});

test('profile PATCH forwards only approved mutation fields', async t => {
  let received;

  const port = await listen(t, async (req, res) => {
    let body = '';

    for await (const chunk of req) {
      body += chunk;
    }

    received = {
      method: req.method,
      headers: req.headers,
      payload: JSON.parse(body),
    };

    json(res, 200, {
      profile: {
        ...profileFixture,
        ...received.payload,
      },
    });
  });

  const base = await gateway(t, port);

  const response = await fetch(
    base + PATH + '/profile',
    {
      method: 'PATCH',
      headers: {
        ...mutationHeaders,
        cookie: `masar_auth_session=${SESSION}`,
      },
      body: JSON.stringify({
        displayName: 'Updated Student',
        locale: 'en',
      }),
    }
  );

  assert.equal(response.status, 200);
  assert.equal(received.method, 'PATCH');
  assert.equal(received.headers.origin, ORIGIN);

  assert.deepEqual(received.payload, {
    displayName: 'Updated Student',
    locale: 'en',
  });

  assert.equal(
    (await response.json()).profile.locale,
    'en'
  );
});

test('profile bridge rejects unauthorized fields, methods and origins', async t => {
  const port = await listen(t, (_req, res) => {
    json(res, 500, {});
    assert.fail('Unexpected upstream request');
  });

  const base = await gateway(t, port);

  for (const payload of [
    {},
    { role: 'admin' },
    { userId: 'another-user' },
    { email: 'another@example.com' },
    { locale: 'invalid' },
    { displayName: 'x'.repeat(81) },
    { displayName: 123 },
    { displayName: 'invalid\nname' },
  ]) {
    const response = await fetch(
      base + PATH + '/profile',
      {
        method: 'PATCH',
        headers: mutationHeaders,
        body: JSON.stringify(payload),
      }
    );

    assert.equal(response.status, 400);
  }

  const foreign = await fetch(
    base + PATH + '/profile',
    {
      method: 'PATCH',
      headers: {
        ...mutationHeaders,
        origin: 'https://example.invalid',
      },
      body: '{"locale":"en"}',
    }
  );

  assert.equal(foreign.status, 403);

  assert.equal(
    (await post(base, '/profile')).status,
    405
  );

  assert.equal(
    (await fetch(
      base + PATH + '/profile?userId=another-user'
    )).status,
    400
  );
});

test('profile bridge rejects invalid roles and malformed upstream data', async t => {
  let mode = 'role';

  const port = await listen(t, (_req, res) => {
    json(res, 200, {
      profile: mode === 'role'
        ? { ...profileFixture, role: 'admin' }
        : { ...profileFixture, userId: 'invalid' },
    });
  });

  const base = await gateway(t, port);

  for (const value of ['role', 'identity']) {
    mode = value;

    const response = await fetch(
      base + PATH + '/profile'
    );

    assert.equal(response.status, 503);
  }
});


const detailsFixture = {
  userId: profileFixture.userId, university: null, major: null, bio: null, learningGoal: null,
  academicYear: null, weeklyGoalMinutes: null, programmingLevel: null, learningFormat: null,
  preferredLanguages: [], createdAt: profileFixture.createdAt, updatedAt: profileFixture.updatedAt,
};
function patchAcademic(base, payload, headers = {}) {
  return fetch(base + PATH + '/profile/details', {
    method: 'PATCH', headers: { ...mutationHeaders, ...headers }, body: JSON.stringify(payload),
  });
}
test('academic bridge accepts fixed GET path and forwards only session cookie', async t => {
  let received;
  const port = await listen(t, (req, res) => {
    received = { url: req.url, headers: req.headers };
    json(res, 200, { details: { ...detailsFixture, privateData: 'secret' }, extra: 'hidden' });
  });
  const base = await gateway(t, port);
  const response = await fetch(base + PATH + '/profile/details', {
    headers: {cookie: `masar_auth_attempt=${ATTEMPT}; masar_auth_session=${SESSION}; other=x`},
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {details: detailsFixture});
  assert.equal(received.url, PATH + '/profile/details');
  assert.equal(received.headers.cookie, `masar_auth_session=${SESSION}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('academic bridge permits bounded multilingual patches without weakening basic profile size limit', async t => {
  let received;
  let count = 0;
  const port = await listen(t, async (req, res) => {
    count++;
    let body = '';
    for await (const chunk of req) body += chunk.toString();
    received = JSON.parse(body);
    json(res, 200, { details: {...detailsFixture, ...received} });
  });
  const base = await gateway(t, port);
  const patch = {bio:'ع'.repeat(500), learningGoal:'ج'.repeat(500), weeklyGoalMinutes:0,
    preferredLanguages:['java','python']};
  const res = await patchAcademic(base, patch, {cookie:`masar_auth_session=${SESSION}`});
  assert.equal(res.status, 200);
  assert.deepEqual(received, patch);
  assert.deepEqual((await res.json()).details.preferredLanguages, ['java','python']);
  assert.equal((await patchAcademic(base, {bio:'x'.repeat(8192)})).status, 400);
  assert.equal((await fetch(base + PATH + '/profile', {
    method:'PATCH',headers:mutationHeaders,body:JSON.stringify({displayName:'x'.repeat(2048)}),
  })).status, 400);
  assert.equal(count,1);
});

test('academic bridge rejects unapproved fields, query overrides and untrusted methods before forwarding', async t => {
  const port = await listen(t, (_req,res) => { json(res,500,{}); assert.fail('Unexpected upstream request'); });
  const base = await gateway(t, port);
  for (const payload of [null, [], {}, {userId:detailsFixture.userId}, {role:'admin'},
    {email:'student@example.invalid'}, {updatedAt:'2026-12-23'}, {major:'x'.repeat(121)},
    {learningGoal:'bad\ntext'}, {academicYear:0}, {weeklyGoalMinutes:'0'},
    {preferredLanguages:[null]}, {preferredLanguages:['unknown']}, {programmingLevel:'expert'}, {learningFormat:'invalid'}]) {
    assert.equal((await patchAcademic(base,payload)).status, 400,JSON.stringify(payload));
  }
  assert.equal((await patchAcademic(base,{major:'Blocked'},{origin:'https://example.invalid'})).status,403);
  assert.equal((await patchAcademic(base,{major:'Blocked'},{'x-masar-auth':'0'})).status,403);
  assert.equal((await post(base,'/profile/details')).status,405);
  assert.equal((await fetch(base + PATH + '/profile/details?userId=other')).status,400);
});

test('academic bridge rejects malformed upstream data and sanitizes errors', async t => {
  let mode = {details:{...detailsFixture, userId:'invalid'}};
  let status = 200;
  const port = await listen(t, (_req,res) => json(res,status,mode));
  const base = await gateway(t,port);
  for (const value of [
    {...detailsFixture,userId:'invalid'}, {...detailsFixture,major:undefined}, {...detailsFixture,bio:'bad\ntext'},
    {...detailsFixture,weeklyGoalMinutes:-1}, {...detailsFixture,preferredLanguages:['java','java']},
  ]) {
    mode = {details:value};
    assert.equal((await fetch(base + PATH + '/profile/details')).status,503);
  }
  status = 401;
  mode = {error:{message:'private provider error'}};
  const response = await fetch(base + PATH + '/profile/details');
  assert.equal(response.status,401);
  assert.ok(!(await response.text()).includes('private provider error'));
});

const LEARNING = '/learning/progress';
const LEARNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const learning = {version:1,userId:LEARNER,revision:1,completedChapters:[1],passedLabs:[]};
const completed = {baseRevision:0,changes:[{kind:'chapter',number:1,completed:true}]};
const learnHeaders = {'x-masar-expected-user':LEARNER, cookie:'masar_auth_session='+SESSION};
test('learning bridge forwards fixed path and only allowed identity assertion and session cookie', async t => {
  const calls=[];
  const port=await listen(t,async(req,res)=>{
    let body=''; for await(const chunk of req)body+=chunk;
    calls.push({url:req.url,method:req.method,headers:req.headers,body});
    json(res,200,learning);
  });
  const base=await gateway(t,port);
  const result=await fetch(base+PATH+LEARNING,{headers:{...learnHeaders,cookie:learnHeaders.cookie+'; masar_auth_attempt='+ATTEMPT+'; unrelated=secret',authorization:'secret','x-extra':'secret'}});
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),learning);
  const updated=await fetch(base+PATH+LEARNING,{method:'PATCH',headers:{...mutationHeaders,...learnHeaders},body:JSON.stringify(completed)});
  assert.equal(updated.status,200);
  assert.equal(calls.length,2);
  assert.equal(calls[0].headers.cookie,learnHeaders.cookie);
  assert.equal(calls[0].headers['x-masar-expected-user'],LEARNER);
  assert.equal(calls[0].headers.authorization,undefined);
  assert.equal(calls[0].headers['x-extra'],undefined);
  assert.equal(calls[0].body,'');
  assert.deepEqual(JSON.parse(calls[1].body),completed);
});
test('learning bridge rejects query, missing or duplicated assertion, body overrides and oversize before forwarding', async t=>{
  let calls=0;
  const port=await listen(t,(_req,res)=>{calls++;json(res,200,learning)});
  const base=await gateway(t,port);
  for(const [url,method,headers,body,status] of [
    [LEARNING,'GET',{},undefined,400],[LEARNING+'?x=1','GET',learnHeaders,undefined,400],
    [LEARNING,'GET',{...learnHeaders,'x-masar-expected-user':LEARNER.toUpperCase()},undefined,400],
    [LEARNING,'GET',{...learnHeaders,'x-masar-expected-user':LEARNER+', '+LEARNER},undefined,400],
    [LEARNING,'POST',learnHeaders,undefined,405],
    [LEARNING,'PATCH',{...mutationHeaders,...learnHeaders},JSON.stringify({...completed,userId:OTHER}),400],
    [LEARNING,'PATCH',{...mutationHeaders,...learnHeaders},JSON.stringify({...completed,changes:[{kind:'lab',number:1,completed:false}]}),400],
    [LEARNING,'PATCH',{...mutationHeaders,...learnHeaders},JSON.stringify(completed)+' '.repeat(4097),413],
    [LEARNING,'PATCH',{...mutationHeaders,...learnHeaders,origin:'https://example.invalid'},JSON.stringify(completed),403],
  ]) assert.equal((await fetch(base+PATH+url,{method,headers,body})).status,status);
  assert.equal(calls,0);
});
test('learning bridge preserves conflict and rejects wrong-account or noncanonical upstream data', async t=>{
  let status=200,payload=learning;
  const port=await listen(t,(_req,res)=>json(res,status,payload));
  const base=await gateway(t,port);
  for(const bad of [{...learning,userId:OTHER},{...learning,completedChapters:[2,1]},{...learning,private:'secret'}]){
    payload=bad;
    assert.equal((await fetch(base+PATH+LEARNING,{headers:learnHeaders})).status,503);
  }
  for(const code of [409,401,403,429,503]){
    status=code;payload={private:'secret'};
    const result=await fetch(base+PATH+LEARNING,{headers:learnHeaders});
    assert.equal(result.status,code);
    const text=await result.text();assert.ok(!text.includes('secret'));
    if(code===409)assert.equal(JSON.parse(text).error.code,'CONFLICT');
  }
});
