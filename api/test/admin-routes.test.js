'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createHandler, MAX_BODY_BYTES } = require('../handler');
const { createAuthService } = require('../auth-service');
const { createAuthRoutes } = require('../auth-routes');
const { createAdminService } = require('../admin-service');
const { createAdminRoutes } = require('../admin-routes');
const adminConfig = require('../admin-config');
const { LIMITS, MAX_QUESTIONS } = require('../quiz-rules');
const { createPasswords } = require('../passwords');
const { createFakeStore, createFakeMailer } = require('./support/fake-auth-store');
const { fakeQuizData } = require('./support/fake-results-store');

const FAST = { N: 1024, r: 8, p: 1, keylen: 32, saltBytes: 16, maxmem: 64 * 1024 * 1024 };
const PASSWORD = 'correct horse battery';
// 23:30 UTC on 28 December is already 29 December in Poland.
const NOW = Date.parse('2026-12-28T23:30:00Z');

const ROUTES = [
  ['GET', '/api/admin/quizzes'],
  ['GET', '/api/admin/quizzes/1'],
  ['GET', '/api/admin/parties'],
  ['POST', '/api/admin/quizzes'],
  ['POST', '/api/admin/quizzes/1'],
  ['POST', '/api/admin/quizzes/1/publish'],
  ['POST', '/api/admin/quizzes/1/unpublish'],
  ['GET', '/api/admin/quizzes/1/positions'],
  ['POST', '/api/admin/quizzes/1/questions/2/positions'],
  ['POST', '/api/admin/parties'],
  ['POST', '/api/admin/parties/1'],
];
const POSITIONS = '/api/admin/quizzes/7/questions/12/positions';

const question = (extra = {}) => ({
  id: null,
  text: 'Pytanie?',
  weight: 2,
  source: { label: 'Sejm', url: 'https://sejm.gov.pl/1', date: '2026-01-02' },
  ...extra,
});
const draft = (extra = {}) => ({
  title: 'Quiz',
  description: null,
  partyIds: [1, 2],
  questions: [question()],
  ...extra,
});
const edit = (extra = {}) => ({ ...draft(), version: 3, removedQuestionIds: [], ...extra });
const position = (extra = {}) => ({
  partyId: 1,
  stance: 'za',
  justification: 'Klub był za.',
  source: { label: 'Sejm', url: null, date: '2026-01-02' },
  ...extra,
});
const stances = (extra = {}) => ({
  version: 3,
  positions: [position()],
  removedPartyIds: [],
  ...extra,
});

// Records every call; `next` is what a write answers.
function createFakeAdminStore() {
  const store = { calls: [], next: { status: 'ok', quiz: { id: 1, title: 'Quiz' } }, fail: null };
  const method =
    (name, answer) =>
    async (...args) => {
      store.calls.push([name, ...args]);
      if (store.fail) throw store.fail;
      return answer(...args);
    };
  return Object.assign(store, {
    listQuizzes: method('listQuizzes', () => [{ id: 1, title: 'Quiz' }]),
    listParties: method('listParties', () => [{ id: 1, name: 'A' }]),
    getQuiz: method('getQuiz', (id) => (id === 1 ? { id: 1, title: 'Quiz' } : null)),
    createQuiz: method('createQuiz', () => store.next),
    saveQuiz: method('saveQuiz', () => store.next),
    setPublished: method('setPublished', () => store.next),
    getPositions: method('getPositions', (id) =>
      id === 1 ? { quiz: { id: 1 }, parties: [], positions: [] } : null,
    ),
    savePositions: method('savePositions', () => store.next),
    createParty: method('createParty', () => store.next),
    renameParty: method('renameParty', () => store.next),
  });
}

// Real HTTP server with the real handler, auth and admin routes; only the stores are in memory.
// `login(email, role)` returns { cookie, id }; `as(user)` sends what the panel sends for that user.
async function withApi(fn, config = adminConfig) {
  const authStore = createFakeStore();
  const mailer = createFakeMailer();
  const passwords = createPasswords({ params: FAST });
  const auth = createAuthRoutes({
    service: createAuthService({ store: authStore, mailer, passwords }),
    env: { AUTH_INSECURE_COOKIES: '1' },
  });
  const store = createFakeAdminStore();
  const admin = createAdminRoutes({
    service: createAdminService({ store, config, now: () => NOW }),
    currentUser: auth.currentUser,
  });
  const server = http.createServer(
    createHandler({ data: fakeQuizData(), ping: async () => {}, auth, admin }),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(method, path, { body, headers = {} } = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        'Sec-Fetch-Site': 'same-origin',
        ...headers,
      },
      body:
        method !== 'POST'
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body ?? {}),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }

  async function login(email, role) {
    const id = await authStore.createUser({
      email,
      passwordHash: await passwords.hashPassword(PASSWORD),
      termsVersion: '2',
    });
    await authStore.markEmailVerified(id);
    authStore.users.get(id).role = role;
    const response = await request('POST', '/api/auth/login', {
      body: { email, password: PASSWORD },
    });
    assert.equal(response.status, 200);
    return { id, cookie: response.headers.get('set-cookie').split(';')[0] };
  }

  const as =
    (user) =>
    (method, path, body, headers = {}) =>
      request(method, path, {
        body,
        headers: { cookie: user.cookie, 'X-Quiz-User': String(user.id), ...headers },
      });

  try {
    await fn({ request, login, as, store, authStore });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const withAdmin = (fn, config) =>
  withApi(async (api) => {
    const user = await api.login('admin@example.com', 'admin');
    await fn({ ...api, user, call: api.as(user) });
  }, config);

// ------------------------------------------------------------------- access

test('every admin endpoint refuses anonymous callers and ordinary users', async () => {
  await withApi(async (api) => {
    const user = await api.login('jan@example.com', 'user');
    for (const [method, path] of ROUTES) {
      const anonymous = await api.request(method, path);
      assert.deepEqual([anonymous.status, anonymous.body.code], [401, 'unauthenticated'], path);
      assert.equal(anonymous.headers.get('cache-control'), 'no-store');
      const ordinary = await api.as(user)(method, path, draft());
      assert.deepEqual([ordinary.status, ordinary.body.code], [403, 'forbidden'], path);
    }
    assert.deepEqual(api.store.calls, []);
  });
});

test('every POST refuses a cross-origin request and an admin page of another account', async () => {
  await withAdmin(async ({ call, store }) => {
    for (const [method, path] of ROUTES.filter(([name]) => name === 'POST')) {
      const foreign = await call(method, path, edit(), { 'Sec-Fetch-Site': 'cross-site' });
      assert.deepEqual([foreign.status, foreign.body.code], [403, 'csrf_rejected'], path);
      const other = await call(method, path, edit(), { 'X-Quiz-User': '999' });
      assert.deepEqual([other.status, other.body.code], [409, 'account_changed'], path);
    }
    assert.deepEqual(store.calls, []);
  });
});

test('losing the role blocks the next request of a live session', async () => {
  await withAdmin(async ({ call, user, authStore }) => {
    assert.equal((await call('GET', '/api/admin/quizzes')).status, 200);
    authStore.users.get(user.id).role = 'user';
    assert.equal((await call('GET', '/api/admin/quizzes')).status, 403);
  });
});

test('unknown paths and methods are 404', async () => {
  await withAdmin(async ({ call }) => {
    for (const [method, path] of [
      ['DELETE', '/api/admin/quizzes/1'],
      ['GET', '/api/admin/quizzes/1/publish'],
      ['GET', '/api/admin/quizzes/0'],
      ['GET', '/api/admin/parties/1'],
      ['POST', '/api/admin/parties/0'],
      ['POST', '/api/admin/quizzes/1/positions'],
      ['GET', '/api/admin/quizzes/1/questions/2/positions'],
      ['POST', '/api/admin/quizzes/1/questions/0/positions'],
      ['GET', '/api/admin/'],
    ]) {
      assert.equal((await call(method, path)).status, 404, `${method} ${path}`);
    }
  });
});

// -------------------------------------------------------------- operations

test('reads return the quizzes, the parties and one quiz', async () => {
  await withAdmin(async ({ call }) => {
    assert.deepEqual((await call('GET', '/api/admin/quizzes')).body, {
      quizzes: [{ id: 1, title: 'Quiz' }],
    });
    assert.deepEqual((await call('GET', '/api/admin/parties')).body, {
      parties: [{ id: 1, name: 'A' }],
    });
    assert.deepEqual((await call('GET', '/api/admin/quizzes/1')).body, {
      quiz: { id: 1, title: 'Quiz' },
    });
    assert.equal((await call('GET', '/api/admin/quizzes/2')).status, 404);
  });
});

test('create and save pass trimmed values on, and an empty draft is allowed', async () => {
  await withAdmin(async ({ call, store }) => {
    const sent = draft({
      title: '  Nowy quiz ',
      description: '   ',
      questions: [
        question({
          text: ' Czy? ',
          source: { label: ' Sejm ', url: ' ', date: ' 2026-01-02 ' },
        }),
      ],
    });
    const created = await call('POST', '/api/admin/quizzes', sent);
    assert.deepEqual([created.status, created.body], [201, { quiz: { id: 1, title: 'Quiz' } }]);
    const stored = {
      title: 'Nowy quiz',
      description: null,
      partyIds: [1, 2],
      questions: [
        {
          id: null,
          text: 'Czy?',
          weight: 2,
          source: { label: 'Sejm', url: null, date: '2026-01-02' },
        },
      ],
    };
    assert.deepEqual(store.calls.at(-1), ['createQuiz', stored]);

    const saved = await call('POST', '/api/admin/quizzes/7', {
      ...sent,
      version: 3,
      removedQuestionIds: [5],
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(store.calls.at(-1), [
      'saveQuiz',
      7,
      { ...stored, version: 3, removedQuestionIds: [5] },
    ]);

    const empty = await call('POST', '/api/admin/quizzes', draft({ partyIds: [], questions: [] }));
    assert.equal(empty.status, 201);
  });
});

test('publish and unpublish pass the version and the wanted state', async () => {
  await withAdmin(async ({ call, store }) => {
    await call('POST', '/api/admin/quizzes/4/publish', { version: 2 });
    assert.deepEqual(store.calls.at(-1), ['setPublished', 4, { version: 2, published: true }]);
    await call('POST', '/api/admin/quizzes/4/unpublish', { version: 3 });
    assert.deepEqual(store.calls.at(-1), ['setPublished', 4, { version: 3, published: false }]);
    for (const body of [{}, { version: '2' }, { version: 0 }, []]) {
      assert.equal((await call('POST', '/api/admin/quizzes/4/publish', body)).status, 400);
    }
  });
});

test('each refusal of the store has its own status and code', async () => {
  await withAdmin(async ({ call, store }) => {
    const problems = [{ code: 'too_few_questions' }];
    for (const [next, status, code] of [
      [{ status: 'quiz_changed' }, 409, 'quiz_changed'],
      [{ status: 'quiz_published' }, 422, 'quiz_published'],
      [{ status: 'invalid_request' }, 400, 'invalid_request'],
      [{ status: 'not_found' }, 404, undefined],
    ]) {
      store.next = next;
      const response = await call('POST', '/api/admin/quizzes/1', edit());
      assert.deepEqual([response.status, response.body.code], [status, code]);
    }
    store.next = { status: 'not_publishable', problems };
    const refused = await call('POST', '/api/admin/quizzes/1/publish', { version: 1 });
    assert.equal(refused.status, 422);
    assert.deepEqual(refused.body, { status: 'error', code: 'not_publishable', problems });
  });
});

// -------------------------------------------------------------- validation

test('values the admin can correct are 422 with the path of each one', async () => {
  await withAdmin(async ({ call, store }) => {
    const response = await call(
      'POST',
      '/api/admin/quizzes',
      draft({
        title: ' ',
        description: 'x'.repeat(LIMITS.description + 1),
        questions: [
          question(),
          question({
            text: 'x'.repeat(LIMITS.text + 1),
            weight: 4,
            source: { label: '', url: 'javascript:alert(1)', date: null },
          }),
        ],
      }),
    );
    assert.equal(response.status, 422);
    assert.deepEqual(response.body, {
      status: 'error',
      code: 'invalid_quiz',
      errors: [
        { path: 'title', reason: 'required' },
        { path: 'description', reason: 'too_long' },
        { path: 'questions.1.text', reason: 'too_long' },
        { path: 'questions.1.weight', reason: 'invalid_weight' },
        { path: 'questions.1.source.label', reason: 'required' },
        { path: 'questions.1.source.url', reason: 'invalid_url' },
        { path: 'questions.1.source.date', reason: 'required' },
      ],
    });
    assert.deepEqual(store.calls, []);
  });
});

test('a source may have the current date in Poland, not a later one', async () => {
  await withAdmin(async ({ call }) => {
    const dated = (date) =>
      draft({ questions: [question({ source: { label: 'S', url: null, date } })] });
    assert.equal((await call('POST', '/api/admin/quizzes', dated('2026-12-29'))).status, 201);
    const later = await call('POST', '/api/admin/quizzes', dated('2026-12-30'));
    assert.deepEqual(later.body.errors, [
      { path: 'questions.0.source.date', reason: 'future_date' },
    ]);
  });
});

test('a body of the wrong shape is 400', async () => {
  await withAdmin(async ({ call, store }) => {
    for (const body of [
      'not json',
      [],
      draft({ title: 5 }),
      draft({ partyIds: [1, 1] }),
      draft({ partyIds: ['1'] }),
      draft({ questions: null }),
      draft({ questions: [question({ id: 0 })] }),
      draft({ questions: [question({ id: undefined })] }),
      draft({ questions: [question({ source: null })] }),
    ]) {
      const response = await call('POST', '/api/admin/quizzes', body);
      assert.deepEqual([response.status, response.body.code], [400, 'invalid_request']);
    }
    for (const body of [
      draft(),
      edit({ version: undefined }),
      edit({ removedQuestionIds: undefined }),
      edit({ removedQuestionIds: [5, 5] }),
    ]) {
      assert.equal((await call('POST', '/api/admin/quizzes/1', body)).status, 400);
    }
    assert.deepEqual(store.calls, []);
  });
});

test('100 questions at the field limits fit in the body limit, 101 questions do not pass', async () => {
  await withAdmin(async ({ call }) => {
    const url = 'https://sejm.gov.pl/';
    const full = question({
      id: 999999999,
      text: 'ż'.repeat(LIMITS.text),
      source: {
        label: 'ż'.repeat(LIMITS.sourceLabel),
        url: url + 'a'.repeat(LIMITS.sourceUrl - url.length),
        date: '2026-01-02',
      },
    });
    const body = edit({
      title: 'ż'.repeat(LIMITS.title),
      description: 'ż'.repeat(LIMITS.description),
      questions: Array(MAX_QUESTIONS).fill(full),
    });
    assert.ok(Buffer.byteLength(JSON.stringify(body)) > MAX_BODY_BYTES);
    assert.equal((await call('POST', '/api/admin/quizzes/1', body)).status, 200);

    const many = edit({ questions: Array(MAX_QUESTIONS + 1).fill(question()) });
    assert.deepEqual((await call('POST', '/api/admin/quizzes/1', many)).body.errors, [
      { path: 'questions', reason: 'too_many' },
    ]);
    const huge = edit({ title: 'x'.repeat(adminConfig.MAX_BODY_BYTES) });
    assert.equal((await call('POST', '/api/admin/quizzes/1', huge)).status, 413);
  });
});

test('the higher body limit applies to admin routes only', async () => {
  await withApi(async (api) => {
    const body = { email: 'x'.repeat(MAX_BODY_BYTES + 1), password: 'x' };
    assert.equal((await api.request('POST', '/api/auth/login', { body })).status, 413);
  });
});

// --------------------------------------------------------------- stances

test('the stances of a quiz are returned as stored, and an unknown quiz is 404', async () => {
  await withAdmin(async ({ call }) => {
    const found = await call('GET', '/api/admin/quizzes/1/positions');
    assert.deepEqual(
      [found.status, found.body],
      [200, { quiz: { id: 1 }, parties: [], positions: [] }],
    );
    assert.equal((await call('GET', '/api/admin/quizzes/2/positions')).status, 404);
  });
});

test('saving stances passes both ids and trimmed values on', async () => {
  await withAdmin(async ({ call, store }) => {
    store.next = { status: 'ok', quiz: { id: 7 }, parties: [], positions: [] };
    const sent = stances({
      positions: [
        position({
          justification: ' Bo tak. ',
          source: { label: ' Sejm ', url: ' ', date: ' 2026-01-02 ' },
          note: 'ignored',
        }),
        position({ partyId: 2, stance: 'wstrzymuje' }),
      ],
      removedPartyIds: [3],
    });
    const saved = await call('POST', POSITIONS, sent);
    assert.deepEqual(
      [saved.status, saved.body],
      [200, { quiz: { id: 7 }, parties: [], positions: [] }],
    );
    assert.deepEqual(store.calls, [
      [
        'savePositions',
        7,
        12,
        {
          version: 3,
          positions: [
            position({ justification: 'Bo tak.' }),
            position({ partyId: 2, stance: 'wstrzymuje' }),
          ],
          removedPartyIds: [3],
        },
      ],
    ]);
  });
});

test('stance values the admin can correct are 422 with the path of each one', async () => {
  await withAdmin(async ({ call, store }) => {
    const response = await call(
      'POST',
      POSITIONS,
      stances({
        positions: [
          position({ justification: 'ż'.repeat(LIMITS.justification) }),
          position({
            partyId: 2,
            justification: ' ',
            source: { label: '', url: 'sejm.gov.pl', date: null },
          }),
          position({
            partyId: 3,
            justification: 'x'.repeat(LIMITS.justification + 1),
            source: { label: 'Sejm', url: null, date: '2026-12-30' },
          }),
        ],
      }),
    );
    assert.equal(response.status, 422);
    assert.deepEqual(response.body, {
      status: 'error',
      code: 'invalid_quiz',
      errors: [
        { path: 'positions.1.justification', reason: 'required' },
        { path: 'positions.1.source.label', reason: 'required' },
        { path: 'positions.1.source.url', reason: 'invalid_url' },
        { path: 'positions.1.source.date', reason: 'required' },
        { path: 'positions.2.justification', reason: 'too_long' },
        { path: 'positions.2.source.date', reason: 'future_date' },
      ],
    });
    assert.deepEqual(store.calls, []);
  });
});

test('stances of the wrong shape are 400', async () => {
  await withAdmin(async ({ call, store }) => {
    for (const body of [
      [],
      stances({ version: undefined }),
      stances({ removedPartyIds: undefined }),
      stances({ removedPartyIds: [3, 3] }),
      stances({ positions: null }),
      stances({ positions: [null] }),
      stances({ positions: [position(), position()] }),
      stances({ positions: [position({ partyId: '1' })] }),
      stances({ positions: [position({ stance: 'brak' })] }),
      stances({ positions: [position({ stance: undefined })] }),
      stances({ positions: [position({ justification: null })] }),
      stances({ positions: [position({ source: undefined })] }),
    ]) {
      const response = await call('POST', POSITIONS, body);
      assert.deepEqual([response.status, response.body.code], [400, 'invalid_request']);
    }
    assert.deepEqual(store.calls, []);
  });
});

test('each refusal of a stance save has its own status and code', async () => {
  await withAdmin(async ({ call, store }) => {
    for (const [next, status, code] of [
      [{ status: 'quiz_changed' }, 409, 'quiz_changed'],
      [{ status: 'invalid_request' }, 400, 'invalid_request'],
      [{ status: 'not_found' }, 404, undefined],
    ]) {
      store.next = next;
      const response = await call('POST', POSITIONS, stances());
      assert.deepEqual([response.status, response.body.code], [status, code]);
    }
    const problems = [{ code: 'question_without_stance', questionId: 12 }];
    store.next = { status: 'last_stance', problems };
    const refused = await call('POST', POSITIONS, stances({ positions: [], removedPartyIds: [1] }));
    assert.equal(refused.status, 422);
    assert.deepEqual(refused.body, { status: 'error', code: 'last_stance', problems });
  });
});

// --------------------------------------------------------------- parties

test('a party is added and renamed with a trimmed name', async () => {
  await withAdmin(async ({ call, store }) => {
    store.next = { status: 'ok', party: { id: 9, name: 'Nowa' } };
    const added = await call('POST', '/api/admin/parties', { name: ' Nowa ' });
    assert.deepEqual([added.status, added.body], [201, { party: { id: 9, name: 'Nowa' } }]);
    const renamed = await call('POST', '/api/admin/parties/9', { name: ' Nowa ' });
    assert.deepEqual([renamed.status, renamed.body], [200, { party: { id: 9, name: 'Nowa' } }]);
    assert.deepEqual(store.calls, [
      ['createParty', 'Nowa'],
      ['renameParty', 9, 'Nowa'],
    ]);
    store.next = { status: 'not_found' };
    assert.equal((await call('POST', '/api/admin/parties/8', { name: 'Nowa' })).status, 404);
  });
});

test('a party name that is missing, too long or taken is 422 at the name', async () => {
  await withAdmin(async ({ call, store }) => {
    store.next = { status: 'duplicate' };
    for (const path of ['/api/admin/parties', '/api/admin/parties/9']) {
      for (const [name, reason] of [
        [' ', 'required'],
        ['x'.repeat(LIMITS.partyName + 1), 'too_long'],
        ['Nowa', 'duplicate'],
      ]) {
        const response = await call('POST', path, { name });
        assert.equal(response.status, 422);
        assert.deepEqual(response.body, {
          status: 'error',
          code: 'invalid_party',
          errors: [{ path: 'name', reason }],
        });
      }
      for (const body of [[], {}, { name: 5 }]) {
        assert.equal((await call('POST', path, body)).status, 400);
      }
    }
  });
});

// ------------------------------------------------------- limits and errors

test('writes are limited per admin, reads are not', async () => {
  const config = { ...adminConfig, LIMITS: { writesPerUser: { max: 2, windowMs: 1000 } } };
  await withAdmin(async ({ call }) => {
    const statuses = [];
    for (let i = 0; i < 3; i += 1) {
      statuses.push((await call('POST', '/api/admin/quizzes', draft())).status);
    }
    assert.deepEqual(statuses, [201, 201, 429]);
    // Every kind of write counts against the same limit.
    for (const [path, body] of [
      [POSITIONS, stances()],
      ['/api/admin/parties', { name: 'Nowa' }],
      ['/api/admin/parties/1', { name: 'Nowa' }],
    ]) {
      assert.equal((await call('POST', path, body)).status, 429, path);
    }
    assert.equal((await call('GET', '/api/admin/quizzes')).status, 200);
  }, config);
});

test('a database error is 503, and only its code is logged', async () => {
  await withAdmin(async ({ call, store }) => {
    store.fail = Object.assign(new Error('secret detail'), { code: 'ECONNREFUSED' });
    const lines = [];
    const original = console.error;
    console.error = (...args) => lines.push(args.join(' '));
    let response;
    try {
      response = await call('POST', '/api/admin/quizzes', draft());
    } finally {
      console.error = original;
    }
    assert.deepEqual([response.status, response.body.code], [503, 'unavailable']);
    assert.deepEqual(lines, ['admin request failed: ECONNREFUSED']);
  });
});
