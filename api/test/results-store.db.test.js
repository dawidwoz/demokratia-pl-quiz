'use strict';

// Real-SQL checks for results-store.js against a SCRATCH MariaDB/MySQL database. Opt-in: skipped unless
// AUTH_DB_TEST=1, and it refuses to run when DB_NAME does not look like a scratch database (it applies
// migrations and deletes every user). `npm test` and CI stay database-free. Run this file on its own:
// auth-store.db.test.js also deletes every user, so the two must not run at the same time.
//
// PowerShell:
//   cd api
//   $env:DB_HOST="localhost"; $env:DB_USER="<user>"; $env:DB_PASSWORD="<password>"
//   $env:DB_NAME="quiz_scratch"; $env:AUTH_DB_TEST="1"
//   node --test test/results-store.db.test.js

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.AUTH_DB_TEST === '1';
const SCRATCH_NAME = /test|scratch/i;
const skip = ENABLED ? false : 'set AUTH_DB_TEST=1 and point DB_* at a scratch database to run';

const db = require('../db');
const authStore = require('../auth-store');
const store = require('../results-store');
const config = require('../results-config');
const { migrate } = require('../migrate');

// Quiz ids far outside the seeded content: saved results do not reference quizzes by foreign key.
const QUIZ = 900001;
const OTHER_QUIZ = 900002;

async function newUser(email) {
  const id = await authStore.createUser({
    email,
    passwordHash: 'scrypt$10$8$1$YQ==$YQ==',
    termsVersion: '2',
  });
  await authStore.markEmailVerified(id);
  return id;
}

async function save(userId, quizId = QUIZ, percent = 50) {
  const saved = await store.saveResult({
    userId,
    quizId,
    quizTitle: 'Quiz testowy',
    answered: 8,
    total: 10,
    parties: [{ id: 1, name: 'Partia A', percent, counted: 8 }],
    consentVersion: '2',
  });
  return saved.id;
}

async function count(where = '1 = 1', params = []) {
  const [rows] = await db.query(`SELECT COUNT(*) AS n FROM saved_results WHERE ${where}`, params);
  return Number(rows[0].n);
}

before(async () => {
  if (!ENABLED) return;
  const name = process.env.DB_NAME || '';
  if (!SCRATCH_NAME.test(name)) {
    throw new Error(
      'refusing to run: DB_NAME must contain "test" or "scratch" (this test deletes all users)',
    );
  }
  await migrate({ log: () => {}, warn: () => {} });
});

after(async () => {
  if (!ENABLED) return;
  await db.write('DELETE FROM users');
  await db.closePool();
});

async function clean() {
  await db.write('DELETE FROM users'); // saved results go with them (ON DELETE CASCADE)
}

test('a saved result reads back with its snapshot, newest first', { skip }, async () => {
  await clean();
  const userId = await newUser('a@example.com');
  const first = await save(userId, QUIZ, 40);
  const second = await save(userId, OTHER_QUIZ, null);
  const results = await store.listResults(userId);
  assert.deepEqual(
    results.map((result) => result.id),
    [second, first],
  );
  assert.equal(results[1].quizTitle, 'Quiz testowy');
  assert.deepEqual(results[1].parties, [{ id: 1, name: 'Partia A', percent: 40, counted: 8 }]);
  assert.equal(results[0].parties[0].percent, null);
  // Catches a time-zone shift (at least 30 min) between Node and the database.
  const offBy = Math.abs(Date.now() - Date.parse(results[0].savedAt));
  assert.ok(offBy < 5 * 60 * 1000, `savedAt is ${Math.round(offBy / 60000)} min off`);
  assert.equal((await store.getResult(userId, first)).id, first);
});

test(
  'the 11th save of one quiz keeps the 10 newest and leaves other quizzes alone',
  { skip },
  async () => {
    await clean();
    const userId = await newUser('a@example.com');
    const otherId = await save(userId, OTHER_QUIZ);
    const ids = [];
    for (let i = 0; i < config.MAX_PER_QUIZ + 1; i += 1) ids.push(await save(userId));
    assert.equal(await count('user_id = ? AND quiz_id = ?', [userId, QUIZ]), config.MAX_PER_QUIZ);
    assert.equal(await store.getResult(userId, ids[0]), null, 'the oldest is deleted');
    assert.notEqual(await store.getResult(userId, ids.at(-1)), null);
    assert.notEqual(await store.getResult(userId, otherId), null);
  },
);

test('concurrent saves of one user never leave more than MAX_PER_QUIZ rows', { skip }, async () => {
  await clean();
  const userId = await newUser('a@example.com');
  for (let i = 0; i < config.MAX_PER_QUIZ - 1; i += 1) await save(userId);
  await Promise.all([save(userId), save(userId), save(userId)]);
  assert.equal(await count('user_id = ? AND quiz_id = ?', [userId, QUIZ]), config.MAX_PER_QUIZ);
});

test("a user can neither read nor delete someone else's result", { skip }, async () => {
  await clean();
  const owner = await newUser('owner@example.com');
  const stranger = await newUser('stranger@example.com');
  const id = await save(owner);
  assert.equal(await store.getResult(stranger, id), null);
  assert.deepEqual(await store.listResults(stranger), []);
  assert.equal(await store.deleteResult(stranger, id), false);
  assert.notEqual(await store.getResult(owner, id), null);
  assert.equal(await store.deleteResult(owner, id), true);
  assert.equal(await store.getResult(owner, id), null);
});

test('a result older than the retention period is hidden, then purged', { skip }, async () => {
  await clean();
  const userId = await newUser('a@example.com');
  const old = await save(userId);
  const fresh = await save(userId);
  await db.write(
    'UPDATE saved_results SET created_at = DATE_SUB(NOW(), INTERVAL ? DAY) WHERE id = ?',
    [config.RETENTION_DAYS + 1, old],
  );
  assert.equal(await store.getResult(userId, old), null);
  assert.deepEqual(
    (await store.listResults(userId)).map((result) => result.id),
    [fresh],
  );
  assert.equal((await store.purgeExpired()).results, 1);
  assert.equal(await count('id = ?', [old]), 0);
  assert.equal(await count('id = ?', [fresh]), 1);
});

test('deleting the user deletes their saved results', { skip }, async () => {
  await clean();
  const userId = await newUser('a@example.com');
  await save(userId);
  await save(userId, OTHER_QUIZ);
  await db.write('DELETE FROM users WHERE id = ?', [userId]);
  assert.equal(await count(), 0);
});
