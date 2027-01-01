'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

// Arguments, messages and exit codes of scripts/set-admin.js with db.transaction stubbed: no database
// needed. The real SQL is exercised by set-admin.db.test.js (opt-in, scratch database).

const db = require('../db');
const { run } = require('../scripts/set-admin');

let original;
beforeEach(() => (original = db.transaction));
afterEach(() => (db.transaction = original));

async function runWith(argv, transaction) {
  db.transaction = transaction;
  const out = [];
  const err = [];
  const code = await run(argv, { out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

test('wrong arguments give the usage and exit code 2, without touching the database', async () => {
  const unused = async () => assert.fail('the database must not be used');
  for (const argv of [
    [],
    ['grant'],
    ['promote', '1'],
    ['grant', '0'],
    ['grant', '01'],
    ['grant', '-1'],
    ['grant', '1 OR 1=1'],
    ['grant', '1234567890'],
    ['grant', 'jan@example.com'],
    ['grant', '1', '2'],
  ]) {
    const { code, err } = await runWith(argv, unused);
    assert.equal(code, 2, argv.join(' '));
    assert.match(err[0], /^usage:/);
  }
});

test('a database failure prints a short code only and exits with 1', async () => {
  const { code, out, err } = await runWith(['grant', '7'], async () => {
    throw Object.assign(new Error("Access denied for user 'u'@'h'"), { code: 'ER_ACCESS_DENIED' });
  });
  assert.deepEqual([code, out, err], [1, [], ['set-admin failed: ER_ACCESS_DENIED']]);
});

test('missing configuration names the variables and exits with 1', async () => {
  const { code, err } = await runWith(['revoke', '7'], async () => {
    throw new db.MissingConfigError(['DB_USER']);
  });
  assert.equal(code, 1);
  assert.match(err[0], /DB_USER/);
});
