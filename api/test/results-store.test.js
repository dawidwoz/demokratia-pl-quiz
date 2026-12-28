'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

// Mapping and call-shape tests for results-store.js with db.query/db.write/db.transaction stubbed: no
// database needed. The real SQL is exercised by results-store.db.test.js (opt-in, scratch database).

const db = require('../db');
const store = require('../results-store');
const config = require('../results-config');

let saved;
let calls;

beforeEach(() => {
  saved = { query: db.query, write: db.write, transaction: db.transaction };
  calls = [];
});

afterEach(() => {
  Object.assign(db, saved);
});

function stub({ query, write } = {}) {
  if (query)
    db.query = async (sql, params) => (calls.push({ query: sql, params }), query(sql, params));
  if (write)
    db.write = async (sql, params) => (calls.push({ write: sql, params }), write(sql, params));
}

// Runs the store's transaction callback against a scripted tx: `answer(sql)` gives each result.
function stubTransaction(answer) {
  const statements = [];
  db.transaction = async (fn) =>
    fn({
      query: async (sql, params) => (statements.push({ sql, params }), answer(sql, params)),
    });
  return statements;
}

const PARTIES = [
  { id: 101, name: 'Partia A', percent: 70, counted: 8 },
  { id: 102, name: 'Partia B', percent: null, counted: 0 },
];

function row(overrides = {}) {
  return {
    id: 5,
    quiz_id: 101,
    quiz_title: 'Sejm X kadencji',
    answered: 8,
    total: 20,
    parties_json: JSON.stringify(PARTIES),
    saved_at: Date.parse('2026-11-29T10:00:00Z') / 1000,
    ...overrides,
  };
}

// Answers of the database while the user is below the cap (no boundary row).
const belowCap = (sql) => {
  if (sql.startsWith('INSERT')) return [{ insertId: 1 }];
  return [sql.includes('UNIX_TIMESTAMP(created_at)') ? [row({ id: 1 })] : []];
};

const INPUT = {
  userId: 3,
  quizId: 101,
  quizTitle: 'Sejm X kadencji',
  answered: 8,
  total: 20,
  parties: PARTIES,
  consentVersion: '2',
};

test('saveResult() locks the user, inserts, then trims to the newest MAX_PER_QUIZ in one transaction', async () => {
  const statements = stubTransaction((sql) => {
    if (sql.startsWith('INSERT')) return [{ insertId: 77 }];
    if (sql.startsWith('SELECT id FROM saved_results')) return [[{ id: 60 }]];
    if (sql.includes('UNIX_TIMESTAMP(created_at)')) return [[row({ id: 77 })]];
    return [[]];
  });
  const saved = await store.saveResult(INPUT);
  assert.deepEqual([saved.id, saved.parties], [77, PARTIES]);
  assert.equal(statements.length, 5);
  assert.deepEqual(statements[4].params, [77], 'read back inside the transaction');
  assert.match(statements[0].sql, /^SELECT id FROM users WHERE id = \? FOR UPDATE$/);
  assert.deepEqual(statements[0].params, [3]);
  assert.match(statements[1].sql, /^INSERT INTO saved_results/);
  assert.deepEqual(statements[1].params, [
    3,
    101,
    'Sejm X kadencji',
    8,
    20,
    JSON.stringify(PARTIES),
    '2',
  ]);
  assert.match(statements[2].sql, /ORDER BY id DESC LIMIT 1 OFFSET \?$/);
  assert.deepEqual(statements[2].params, [3, 101, config.MAX_PER_QUIZ - 1]);
  assert.match(
    statements[3].sql,
    /^DELETE FROM saved_results WHERE user_id = \? AND quiz_id = \? AND id < \?$/,
  );
  assert.deepEqual(statements[3].params, [3, 101, 60]);
});

test('saveResult() deletes nothing while the user has fewer than MAX_PER_QUIZ results of the quiz', async () => {
  const statements = stubTransaction(belowCap);
  await store.saveResult(INPUT);
  assert.equal(statements.length, 4);
  assert.equal(
    statements.some((statement) => statement.sql.startsWith('DELETE')),
    false,
  );
});

test('saveResult() stores only id, name, percent and counted for each party', async () => {
  const statements = stubTransaction(belowCap);
  await store.saveResult({
    ...INPUT,
    parties: [{ ...PARTIES[0], answers: { 1: 'za' }, fraction: 0.7 }],
  });
  assert.equal(statements[1].params[5], JSON.stringify([PARTIES[0]]));
});

test('saveResult() fails, so the transaction rolls back, when the row cannot be read back', async () => {
  const readBack = (rows) => (sql) => {
    if (sql.startsWith('INSERT')) return [{ insertId: 1 }];
    return [sql.includes('UNIX_TIMESTAMP(created_at)') ? rows : []];
  };
  for (const rows of [[], [row({ parties_json: '[' })]]) {
    stubTransaction(readBack(rows));
    await assert.rejects(store.saveResult(INPUT), (error) => error.code === 'SAVED_UNREADABLE');
  }
});

test('the save time is read as epoch seconds, as a number or a string, never as a local date', async () => {
  for (const saved_at of [1764410400, '1764410400']) {
    stub({ query: async () => [[row({ saved_at })]] });
    assert.equal((await store.getResult(3, 5)).savedAt, '2025-11-29T10:00:00.000Z');
  }
  assert.match(calls[0].query, /UNIX_TIMESTAMP\(created_at\) AS saved_at/);
});

test('listResults() filters by user and age and maps rows newest first', async () => {
  stub({ query: async () => [[row({ id: 9 }), row({ id: 5 })]] });
  const results = await store.listResults(3);
  assert.match(
    calls[0].query,
    /WHERE user_id = \? AND created_at > DATE_SUB\(NOW\(\), INTERVAL \? DAY\)/,
  );
  assert.match(calls[0].query, /ORDER BY id DESC$/);
  assert.deepEqual(calls[0].params, [3, config.RETENTION_DAYS]);
  assert.deepEqual(
    results.map((result) => result.id),
    [9, 5],
  );
  assert.deepEqual(results[1], {
    id: 5,
    quizId: 101,
    quizTitle: 'Sejm X kadencji',
    savedAt: '2026-11-29T10:00:00.000Z',
    answered: 8,
    total: 20,
    parties: PARTIES,
  });
});

test('listResults() skips rows whose stored parties or date are unusable', async () => {
  stub({
    query: async () => [
      [
        row({ id: 1, parties_json: 'not json' }),
        row({ id: 2, parties_json: JSON.stringify({ id: 101 }) }),
        row({
          id: 3,
          parties_json: JSON.stringify([{ id: 101, name: 'A', percent: 140, counted: 1 }]),
        }),
        row({ id: 4, parties_json: JSON.stringify([{ id: 101, name: 'A', percent: 50 }]) }),
        row({ id: 5, saved_at: null }),
        row({ id: 6 }),
      ],
    ],
  });
  assert.deepEqual(
    (await store.listResults(3)).map((result) => result.id),
    [6],
  );
});

test('getResult() needs the id, the owner and an unexpired row', async () => {
  stub({ query: async () => [[row()]] });
  assert.equal((await store.getResult(3, 5)).id, 5);
  assert.match(
    calls[0].query,
    /WHERE id = \? AND user_id = \? AND created_at > DATE_SUB\(NOW\(\), INTERVAL \? DAY\)/,
  );
  assert.deepEqual(calls[0].params, [5, 3, config.RETENTION_DAYS]);
  stub({ query: async () => [[]] });
  assert.equal(await store.getResult(4, 5), null);
  stub({ query: async () => [[row({ parties_json: '[' })]] });
  assert.equal(await store.getResult(3, 5), null);
});

test("deleteResult() deletes only the owner's row and reports whether it did", async () => {
  stub({ write: async () => [{ affectedRows: 1 }] });
  assert.equal(await store.deleteResult(3, 5), true);
  assert.match(calls[0].write, /^DELETE FROM saved_results WHERE id = \? AND user_id = \?$/);
  assert.deepEqual(calls[0].params, [5, 3]);
  stub({ write: async () => [{ affectedRows: 0 }] });
  assert.equal(await store.deleteResult(4, 5), false);
});

test('purgeExpired() deletes results older than the retention period by the database clock', async () => {
  stub({ write: async () => [{ affectedRows: 2 }] });
  assert.deepEqual(await store.purgeExpired(), { results: 2 });
  assert.match(calls[0].write, /created_at <= DATE_SUB\(NOW\(\), INTERVAL \? DAY\)/);
  assert.deepEqual(calls[0].params, [config.RETENTION_DAYS]);
});
