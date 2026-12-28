'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createResultsService } = require('../results-service');
const config = require('../results-config');
const { createFakeResultsStore, fakeQuizData } = require('./support/fake-results-store');

const USER = { id: 7, email: 'jan@example.com' };
const OTHER = { id: 8, email: 'ewa@example.com' };

const ANSWERS = [1, 2, 3, 4].map((questionId) => ({ questionId, answer: 'za' }));
const BODY = { quizId: 1, answers: ANSWERS, consent: true, consentVersion: '2' };

function setup(overrides = {}) {
  const store = createFakeResultsStore();
  const data = fakeQuizData();
  let time = 1_700_000_000_000;
  const clock = { now: () => time, advance: (ms) => (time += ms) };
  const service = createResultsService({
    store,
    data,
    consentVersion: '2',
    now: clock.now,
    ...overrides,
  });
  return { store, data, service, clock };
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

test('save: recomputes the result on the server and stores only the party percents', async () => {
  const env = setup();
  const result = await env.service.save(USER, BODY);
  assert.equal(result.status, 201);
  assert.deepEqual(result.body.result.parties, [
    { id: 1, name: 'A', percent: 100, counted: 4 },
    { id: 2, name: 'B', percent: 0, counted: 4 },
    { id: 3, name: 'C', percent: null, counted: 0 },
  ]);
  assert.equal(result.body.result.quizTitle, 'Quiz testowy');
  assert.deepEqual([result.body.result.answered, result.body.result.total], [4, 4]);

  assert.equal(env.store.saved.length, 1);
  const input = env.store.saved[0];
  assert.deepEqual(Object.keys(input).sort(), [
    'answered',
    'consentVersion',
    'parties',
    'quizId',
    'quizTitle',
    'total',
    'userId',
  ]);
  assert.equal(input.userId, USER.id);
  assert.equal(input.consentVersion, '2');
  assert.equal(JSON.stringify(input).includes('"za"'), false, 'no answer reaches the store');
});

test('save: percents equal the anonymous formula for partial and mixed answers', async () => {
  const env = setup();
  const result = await env.service.save(USER, {
    quizId: 1,
    consent: true,
    consentVersion: '2',
    answers: [
      { questionId: 1, answer: 'za' },
      { questionId: 2, answer: 'wstrzymuje' },
    ],
  });
  assert.equal(result.status, 201);
  // A: za + (wstrzymuje vs za = 0.25) over 2 -> 62.5 -> 63; B: 0 + 0.25 over 2 -> 12.5 -> 13.
  assert.deepEqual(
    result.body.result.parties.map((party) => [party.name, party.percent, party.counted]),
    [
      ['A', 63, 2],
      ['B', 13, 2],
      ['C', null, 0],
    ],
  );
});

test('save: without explicit consent nothing is computed or stored', async () => {
  const env = setup();
  for (const consent of [undefined, false, 'true', 1]) {
    const result = await env.service.save(USER, { ...BODY, consent });
    assert.deepEqual(
      [result.status, result.body.code],
      [422, 'consent_required'],
      `consent ${consent}`,
    );
  }
  assert.equal(env.data.calls, 0);
  assert.equal(env.store.saved.length, 0);
});

test('save: consent given under another policy version is 409 and nothing is stored', async () => {
  const env = setup();
  for (const consentVersion of ['1', '3', 2, undefined]) {
    const result = await env.service.save(USER, { ...BODY, consentVersion });
    assert.deepEqual([result.status, result.body.code], [409, 'consent_outdated']);
  }
  assert.equal(env.data.calls, 0);
  assert.equal(env.store.saved.length, 0);
});

test('save: answers from the saved row itself, with no second read that could fail', async () => {
  const env = setup();
  env.store.getResult = async () => {
    throw Object.assign(new Error('x'), { code: 'PROTOCOL_SEQUENCE_TIMEOUT' });
  };
  assert.equal((await env.service.save(USER, BODY)).status, 201);
});

test('save: malformed bodies are 400 invalid_request', async () => {
  const env = setup();
  for (const body of [
    null,
    [],
    'x',
    { ...BODY, quizId: '1' },
    { ...BODY, quizId: 0 },
    { ...BODY, quizId: 1.5 },
    { ...BODY, answers: 'za' },
    { ...BODY, answers: [{ questionId: 99, answer: 'za' }] },
    { ...BODY, answers: [{ questionId: 1, answer: 'tak' }] },
    { ...BODY, answers: [ANSWERS[0], ANSWERS[0]] },
  ]) {
    const result = await env.service.save(USER, body);
    assert.deepEqual(
      [result.status, result.body.code],
      [400, 'invalid_request'],
      JSON.stringify(body),
    );
  }
  assert.equal(env.store.saved.length, 0);
});

test('save: an unknown quiz is 404 and fewer than half answered is 422 with minAnswered', async () => {
  const env = setup();
  const unknown = await env.service.save(USER, { ...BODY, quizId: 2 });
  assert.deepEqual([unknown.status, unknown.body], [404, { status: 'not_found' }]);
  const few = await env.service.save(USER, { ...BODY, answers: [ANSWERS[0]] });
  assert.deepEqual(
    [few.status, few.body],
    [422, { status: 'error', code: 'insufficient_answers', answered: 1, total: 4, minAnswered: 2 }],
  );
  assert.equal(env.store.saved.length, 0);
});

test('save: the per-user limit allows the budget per window, then 429, per user', async () => {
  const env = setup();
  const { max, windowMs } = config.LIMITS.savesPerUser;
  for (let i = 0; i < max; i += 1) assert.equal((await env.service.save(USER, BODY)).status, 201);
  const limited = await env.service.save(USER, BODY);
  assert.deepEqual([limited.status, limited.body.code], [429, 'rate_limited']);
  assert.equal((await env.service.save(OTHER, BODY)).status, 201);
  env.clock.advance(windowMs);
  assert.equal((await env.service.save(USER, BODY)).status, 201);
});

test('save: invalid quiz data in the database is an error with a fixed code, not a 4xx', async () => {
  const env = setup({
    data: {
      async getScoringData() {
        return {
          title: 'Zły quiz',
          questions: [{ id: 1, weight: 9 }],
          parties: [],
          details: [],
        };
      },
    },
  });
  await assert.rejects(
    env.service.save(USER, { ...BODY, answers: [ANSWERS[0]] }),
    (error) => error.code === 'INVALID_QUIZ_DATA',
  );
});

test('list, get and remove only ever see the caller’s own results', async () => {
  const env = setup();
  const mine = (await env.service.save(USER, BODY)).body.result.id;
  const theirs = (await env.service.save(OTHER, BODY)).body.result.id;

  const list = await env.service.list(USER);
  assert.deepEqual([list.status, list.body.results.map((result) => result.id)], [200, [mine]]);
  assert.equal((await env.service.get(USER, mine)).body.result.id, mine);
  assert.deepEqual(await env.service.get(USER, theirs), {
    status: 404,
    body: { status: 'not_found' },
  });
  assert.deepEqual(await env.service.remove(USER, theirs), {
    status: 404,
    body: { status: 'not_found' },
  });
  assert.ok(env.store.rows.has(theirs));
  assert.deepEqual(await env.service.remove(USER, mine), { status: 200, body: { status: 'ok' } });
  assert.deepEqual((await env.service.list(USER)).body.results, []);
});

test('an expired result is not returned', async () => {
  const env = setup();
  const id = (await env.service.save(USER, BODY)).body.result.id;
  env.store.expire(id);
  assert.equal((await env.service.get(USER, id)).status, 404);
  assert.deepEqual((await env.service.list(USER)).body.results, []);
});

test('housekeeping runs at most once per interval and a failure only logs a short code', async () => {
  const env = setup();
  await env.service.list(USER);
  await env.service.list(USER);
  assert.equal(env.store.log.filter((name) => name === 'purgeExpired').length, 1);
  env.clock.advance(config.PURGE_INTERVAL_MS);
  env.store.purgeExpired = async () => {
    throw Object.assign(new Error('secret detail jan@example.com'), { code: 'ECONNREFUSED' });
  };
  const lines = await captureConsole(async () => {
    await env.service.list(USER);
    await new Promise((resolve) => setImmediate(resolve));
  });
  assert.deepEqual(lines, ['results housekeeping failed: ECONNREFUSED']);
});
