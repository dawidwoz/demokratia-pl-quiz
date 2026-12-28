'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createHandler, MAX_BODY_BYTES } = require('../handler');
const { createAuthService } = require('../auth-service');
const { createAuthRoutes } = require('../auth-routes');
const { createResultsService } = require('../results-service');
const { createResultsRoutes } = require('../results-routes');
const { createPasswords } = require('../passwords');
const { hashToken } = require('../tokens');
const { createFakeStore, createFakeMailer } = require('./support/fake-auth-store');
const { createFakeResultsStore, fakeQuizData } = require('./support/fake-results-store');

const FAST = { N: 1024, r: 8, p: 1, keylen: 32, saltBytes: 16, maxmem: 64 * 1024 * 1024 };
const PASSWORD = 'correct horse battery';
const ANSWERS = [1, 2, 3, 4].map((questionId) => ({ questionId, answer: 'za' }));
const SAVE = { quizId: 1, answers: ANSWERS, consent: true, consentVersion: '2' };

// Real HTTP server on port 0 with the real handler, auth routes/service and results routes/service,
// in-memory stores and a recording mailer. Requests default to what a browser sends from the same
// origin, with X-Quiz-User naming the user the cookie belongs to. `login(email)` registers, verifies and
// logs in, and returns the Cookie header to send.
async function withApi(fn) {
  const authStore = createFakeStore();
  const mailer = createFakeMailer();
  const authService = createAuthService({
    store: authStore,
    mailer,
    passwords: createPasswords({ params: FAST }),
  });
  const auth = createAuthRoutes({ service: authService, env: { AUTH_INSECURE_COOKIES: '1' } });
  const resultsStore = createFakeResultsStore();
  const data = fakeQuizData();
  const results = createResultsRoutes({
    service: createResultsService({ store: resultsStore, data, consentVersion: '2' }),
    currentUser: auth.currentUser,
  });
  const server = http.createServer(createHandler({ data, ping: async () => {}, auth, results }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const userIds = new Map(); // cookie -> user id

  function request(method, path, { body, headers = {} } = {}) {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        'Sec-Fetch-Site': 'same-origin',
        ...(userIds.has(headers.cookie) ? { 'X-Quiz-User': userIds.get(headers.cookie) } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
  }

  async function login(email = 'jan@example.com') {
    await request('POST', '/api/auth/register', {
      body: { email, password: PASSWORD, acceptTerms: true },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const { token } = mailer.sent.at(-1);
    assert.equal(
      (await request('POST', '/api/auth/verify-email', { body: { token } })).status,
      200,
    );
    const response = await request('POST', '/api/auth/login', {
      body: { email, password: PASSWORD },
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    userIds.set(cookie, String((await response.json()).user.id));
    return cookie;
  }

  const api = { request, login, authStore, resultsStore, data };
  try {
    await fn(api);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function captureConsole(fn) {
  const lines = [];
  const saved = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...args) => lines.push(args.join(' '));
  try {
    await fn();
  } finally {
    Object.assign(console, saved);
  }
  return lines;
}

// ----------------------------------------------------------------- full flow

test('save -> list -> get -> delete works end to end for the logged-in owner', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const saved = await api.request('POST', '/api/results', { body: SAVE, headers: { cookie } });
    assert.equal(saved.status, 201);
    const { result } = await saved.json();
    assert.equal(result.quizId, 1);
    assert.equal(result.quizTitle, 'Quiz testowy');
    assert.deepEqual(result.parties[0], { id: 1, name: 'A', percent: 100, counted: 4 });
    assert.equal(api.resultsStore.saved[0].consentVersion, '2');

    const list = await api.request('GET', '/api/results', { headers: { cookie } });
    assert.equal(list.status, 200);
    assert.deepEqual(
      (await list.json()).results.map((item) => item.id),
      [result.id],
    );

    const one = await api.request('GET', `/api/results/${result.id}`, { headers: { cookie } });
    assert.deepEqual((await one.json()).result, result);

    const removed = await api.request('DELETE', `/api/results/${result.id}`, {
      headers: { cookie },
    });
    assert.deepEqual([removed.status, await removed.json()], [200, { status: 'ok' }]);
    const gone = await api.request('GET', `/api/results/${result.id}`, { headers: { cookie } });
    assert.equal(gone.status, 404);
  });
});

test('the saved percents equal what the anonymous result endpoint shows for the same answers', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const answers = [
      { questionId: 1, answer: 'za' },
      { questionId: 2, answer: 'wstrzymuje' },
      { questionId: 3, answer: 'przeciw' },
    ];
    const anonymous = await (
      await api.request('POST', '/api/quizzes/1/result', { body: { answers } })
    ).json();
    const saved = await (
      await api.request('POST', '/api/results', {
        body: { ...SAVE, answers },
        headers: { cookie },
      })
    ).json();
    assert.deepEqual(saved.result.parties, anonymous.parties);
    assert.deepEqual(
      [saved.result.answered, saved.result.total],
      [anonymous.answered, anonymous.total],
    );
  });
});

// ------------------------------------------------------------ access control

test('without a valid session every results route is 401 and nothing is read or stored', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const id = (
      await (await api.request('POST', '/api/results', { body: SAVE, headers: { cookie } })).json()
    ).result.id;
    api.resultsStore.log.length = 0;

    const attempts = [
      ['POST', '/api/results', SAVE],
      ['GET', '/api/results'],
      ['GET', `/api/results/${id}`],
      ['DELETE', `/api/results/${id}`],
    ];
    for (const headers of [{}, { cookie: 'sid=' + 'A'.repeat(43) }, { cookie: 'sid=garbage' }]) {
      for (const [method, path, body] of attempts) {
        const response = await api.request(method, path, { body, headers });
        assert.deepEqual(
          [response.status, await response.json()],
          [401, { status: 'error', code: 'unauthenticated' }],
          `${method} ${path} ${JSON.stringify(headers)}`,
        );
      }
    }
    assert.deepEqual(api.resultsStore.log, []);
    assert.equal(api.data.calls, 1, 'only the first, logged-in save read quiz data');
  });
});

test('an expired session is 401 even though the cookie is still sent', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    api.authStore.expireSession(hashToken(cookie.split('=')[1]));
    const response = await api.request('GET', '/api/results', { headers: { cookie } });
    assert.equal(response.status, 401);
  });
});

test("a user can neither read nor delete another user's result (404, as if missing)", async () => {
  await withApi(async (api) => {
    const owner = await api.login('owner@example.com');
    const stranger = await api.login('stranger@example.com');
    const id = (
      await (
        await api.request('POST', '/api/results', { body: SAVE, headers: { cookie: owner } })
      ).json()
    ).result.id;

    const list = await api.request('GET', '/api/results', { headers: { cookie: stranger } });
    assert.deepEqual((await list.json()).results, []);
    for (const method of ['GET', 'DELETE']) {
      const response = await api.request(method, `/api/results/${id}`, {
        headers: { cookie: stranger },
      });
      assert.deepEqual([response.status, await response.json()], [404, { status: 'not_found' }]);
    }
    const missing = await api.request('GET', '/api/results/999', { headers: { cookie: owner } });
    assert.deepEqual([missing.status, await missing.json()], [404, { status: 'not_found' }]);
    assert.ok(api.resultsStore.rows.has(id));
  });
});

test('POST and DELETE from another origin are 403 before the session is checked', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const crossSite = { cookie, 'Sec-Fetch-Site': 'cross-site' };
    const post = await api.request('POST', '/api/results', { body: SAVE, headers: crossSite });
    assert.deepEqual([post.status, (await post.json()).code], [403, 'csrf_rejected']);
    const del = await api.request('DELETE', '/api/results/1', { headers: crossSite });
    assert.equal(del.status, 403);
    // Without Sec-Fetch-Site, a foreign Origin is refused and the matching one accepted.
    const foreign = await fetch(`http://127.0.0.1:${new URL(post.url).port}/api/results`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', cookie },
      body: JSON.stringify(SAVE),
    });
    assert.equal(foreign.status, 403);
    const anonymous = await api.request('POST', '/api/results', {
      body: SAVE,
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    });
    assert.equal(anonymous.status, 403, 'CSRF is checked before the login');
    assert.equal(api.resultsStore.saved.length, 0);
  });
});

test('POST and DELETE from a page showing another user are 409 and change nothing', async () => {
  await withApi(async (api) => {
    const jan = await api.login('jan@example.com');
    const ewa = await api.login('ewa@example.com');
    const id = (
      await (
        await api.request('POST', '/api/results', { body: SAVE, headers: { cookie: ewa } })
      ).json()
    ).result.id;
    const janId = String(api.authStore.userByEmail('jan@example.com').id);
    for (const shown of [janId, '', 'abc']) {
      const headers = { cookie: ewa, 'X-Quiz-User': shown };
      for (const [method, path, body] of [
        ['POST', '/api/results', SAVE],
        ['DELETE', `/api/results/${id}`],
      ]) {
        const response = await api.request(method, path, { body, headers });
        assert.deepEqual([response.status, (await response.json()).code], [409, 'account_changed']);
      }
    }
    assert.equal(api.resultsStore.saved.length, 1);
    assert.ok(api.resultsStore.rows.has(id));
    // The header is not authentication: naming the owner does not open their result.
    const ewaId = String(api.authStore.userByEmail('ewa@example.com').id);
    const forged = await api.request('DELETE', `/api/results/${id}`, {
      headers: { cookie: jan, 'X-Quiz-User': ewaId },
    });
    assert.equal(forged.status, 409);
    assert.ok(api.resultsStore.rows.has(id));
  });
});

// ------------------------------------------------------------ request errors

test('save errors: consent, body, unknown quiz, too few answers, too large', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const post = (body) => api.request('POST', '/api/results', { body, headers: { cookie } });
    const expect = async (body, status, code) => {
      const response = await post(body);
      const json = await response.json();
      assert.deepEqual([response.status, json.code ?? json.status], [status, code]);
      return json;
    };
    await expect({ ...SAVE, consent: false }, 422, 'consent_required');
    await expect('{"quizId":', 400, 'invalid_request');
    await expect({ ...SAVE, answers: [{ questionId: 9, answer: 'za' }] }, 400, 'invalid_request');
    await expect({ ...SAVE, quizId: 2 }, 404, 'not_found');
    const few = await expect({ ...SAVE, answers: [ANSWERS[0]] }, 422, 'insufficient_answers');
    assert.equal(few.minAnswered, 2);
    await expect('x'.repeat(MAX_BODY_BYTES + 1), 413, 'payload_too_large');
    const plain = await api.request('POST', '/api/results', {
      body: undefined,
      headers: { cookie, 'Content-Type': 'text/plain' },
    });
    assert.equal(plain.status, 400);
    assert.equal(api.resultsStore.saved.length, 0);
  });
});

test('the 31st save of one user within an hour is 429 rate_limited', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    for (let i = 0; i < 30; i += 1) {
      const response = await api.request('POST', '/api/results', {
        body: SAVE,
        headers: { cookie },
      });
      assert.equal(response.status, 201);
    }
    const limited = await api.request('POST', '/api/results', { body: SAVE, headers: { cookie } });
    assert.deepEqual([limited.status, (await limited.json()).code], [429, 'rate_limited']);
  });
});

test('only 10 results per quiz are kept, newest first', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const ids = [];
    for (let i = 0; i < 11; i += 1) {
      const response = await api.request('POST', '/api/results', {
        body: SAVE,
        headers: { cookie },
      });
      ids.push((await response.json()).result.id);
    }
    const list = await (await api.request('GET', '/api/results', { headers: { cookie } })).json();
    assert.deepEqual(
      list.results.map((item) => item.id),
      ids.slice(1).reverse(),
    );
  });
});

test('unknown paths and methods under /api/results are 404', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    for (const [method, path] of [
      ['PUT', '/api/results'],
      ['DELETE', '/api/results'],
      ['POST', '/api/results/1'],
      ['GET', '/api/results/0'],
      ['GET', '/api/results/abc'],
      ['GET', '/api/results/1/x'],
      ['GET', '/api/resultsx'],
    ]) {
      const response = await api.request(method, path, { headers: { cookie } });
      assert.equal(response.status, 404, `${method} ${path}`);
    }
  });
});

test('a store failure is 503 unavailable; only the short code is logged', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    api.resultsStore.failWith = Object.assign(new Error('jan@example.com za'), {
      code: 'ECONNREFUSED',
    });
    const lines = await captureConsole(async () => {
      const response = await api.request('POST', '/api/results', {
        body: SAVE,
        headers: { cookie },
      });
      assert.deepEqual(
        [response.status, await response.json()],
        [503, { status: 'error', code: 'unavailable' }],
      );
    });
    assert.deepEqual(lines, ['results request failed: ECONNREFUSED']);
  });
});

test('no answer, email or body is logged on success and on client errors', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    const lines = await captureConsole(async () => {
      for (const body of [SAVE, { ...SAVE, consent: false }, { ...SAVE, answers: [ANSWERS[0]] }]) {
        await api.request('POST', '/api/results', { body, headers: { cookie } });
      }
      await api.request('GET', '/api/results', { headers: { cookie } });
      await api.request('DELETE', '/api/results/1', { headers: { cookie } });
      await api.request('POST', '/api/results', { body: SAVE });
    });
    assert.deepEqual(lines, []);
  });
});

test('every results response is no-store, including errors', async () => {
  await withApi(async (api) => {
    const cookie = await api.login();
    for (const [method, path, headers] of [
      ['GET', '/api/results', { cookie }],
      ['GET', '/api/results', {}],
      ['GET', '/api/results/5', { cookie }],
      ['PUT', '/api/results', { cookie }],
    ]) {
      const response = await api.request(method, path, { headers });
      assert.equal(response.headers.get('cache-control'), 'no-store', `${method} ${path}`);
    }
  });
});

// ------------------------------------------------------------ anonymity contract

test('with results wired in, the quiz routes do no session lookup or storage, even with a session cookie', async () => {
  await withApi(async (api) => {
    // A live cookie on purpose: without one a lookup would leave no trace in the log.
    const headers = { cookie: await api.login() };
    api.authStore.log.length = 0;
    const list = await api.request('GET', '/api/quizzes', { headers });
    const quiz = await api.request('GET', '/api/quizzes/1', { headers });
    const result = await api.request('POST', '/api/quizzes/1/result', {
      body: { answers: ANSWERS },
      headers,
    });
    assert.deepEqual([list.status, quiz.status, result.status], [200, 200, 200]);
    assert.equal(result.headers.get('set-cookie'), null);
    assert.deepEqual(api.authStore.log, []);
    assert.deepEqual(api.resultsStore.log, []);
  });
});
