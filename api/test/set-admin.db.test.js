'use strict';

// Real-SQL checks for scripts/set-admin.js against a SCRATCH MariaDB/MySQL database. Opt-in: skipped
// unless AUTH_DB_TEST=1, and it refuses to run when DB_NAME does not look like a scratch database (it
// applies migrations and deletes every user). CI runs this file with `npm run test:db`; for PowerShell
// see quiz-data.db.test.js.

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.AUTH_DB_TEST === '1';
const SCRATCH_NAME = /test|scratch/i;
const skip = ENABLED ? false : 'set AUTH_DB_TEST=1 and point DB_* at a scratch database to run';

const db = require('../db');
const store = require('../auth-store');
const { run } = require('../scripts/set-admin');
const { migrate } = require('../migrate');

before(async () => {
  if (!ENABLED) return;
  if (!SCRATCH_NAME.test(process.env.DB_NAME || '')) {
    throw new Error(
      'refusing to run: DB_NAME must contain "test" or "scratch" (this test deletes all users)',
    );
  }
  await migrate({ log: () => {}, warn: () => {} });
});

beforeEach(async () => {
  if (ENABLED) await db.write('DELETE FROM users');
});

after(async () => {
  if (!ENABLED) return;
  await db.write('DELETE FROM users');
  await db.closePool();
});

async function newUser(email, { verified = true } = {}) {
  const id = await store.createUser({
    email,
    passwordHash: 'scrypt$10$8$1$YQ==$YQ==',
    termsVersion: '2',
  });
  if (verified) await store.markEmailVerified(id);
  return id;
}

async function setAdmin(action, id) {
  const lines = [];
  const log = (line) => lines.push(line);
  const code = await run([action, String(id)], { out: log, err: log });
  return { code, message: lines.join('\n') };
}

async function roleOf(id) {
  const [[row]] = await db.query('SELECT role FROM users WHERE id = ?', [id]);
  return row.role;
}

test('grant makes only that account an admin, and repeating it succeeds', { skip }, async () => {
  const id = await newUser('a@example.com');
  const other = await newUser('b@example.com');
  const first = await setAdmin('grant', id);
  assert.equal(first.code, 0);
  assert.ok(!first.message.includes('@'), 'the message never shows an email');
  assert.equal((await setAdmin('grant', id)).code, 0);
  assert.deepEqual([await roleOf(id), await roleOf(other)], ['admin', 'user']);
});

test('grant refuses an unverified and an unknown account', { skip }, async () => {
  const id = await newUser('u@example.com', { verified: false });
  const unverified = await setAdmin('grant', id);
  assert.equal(unverified.code, 1);
  assert.match(unverified.message, /not verified/);
  assert.equal(await roleOf(id), 'user');
  const unknown = await setAdmin('grant', 999999999);
  assert.equal(unknown.code, 1);
  assert.match(unknown.message, /no account/);
});

test('revoke works while another admin remains and refuses the last one', { skip }, async () => {
  const a = await newUser('a@example.com');
  const b = await newUser('b@example.com');
  await setAdmin('grant', a);
  await setAdmin('grant', b);
  assert.equal((await setAdmin('revoke', a)).code, 0);
  assert.equal((await setAdmin('revoke', a)).code, 0, 'repeating it changes nothing');
  const last = await setAdmin('revoke', b);
  assert.equal(last.code, 1);
  assert.match(last.message, /last admin/);
  assert.deepEqual([await roleOf(a), await roleOf(b)], ['user', 'admin']);
});

test('two revokes at the same time leave one admin', { skip }, async () => {
  const a = await newUser('a@example.com');
  const b = await newUser('b@example.com');
  await setAdmin('grant', a);
  await setAdmin('grant', b);
  const results = await Promise.all([setAdmin('revoke', a), setAdmin('revoke', b)]);
  assert.deepEqual(results.map((result) => result.code).sort(), [0, 1]);
  assert.deepEqual([await roleOf(a), await roleOf(b)].sort(), ['admin', 'user']);
});
