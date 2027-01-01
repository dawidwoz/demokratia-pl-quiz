'use strict';

// Real-SQL checks for quiz-data.js and the publishing migrations against a SCRATCH MariaDB/MySQL
// database. Opt-in: skipped unless AUTH_DB_TEST=1, and it refuses to run when DB_NAME does not look like
// a scratch database (it applies migrations and writes a quiz, which it deletes again). CI runs it.
//
// PowerShell:
//   cd api
//   $env:DB_HOST="localhost"; $env:DB_USER="<user>"; $env:DB_PASSWORD="<password>"
//   $env:DB_NAME="quiz_scratch"; $env:AUTH_DB_TEST="1"
//   npm run test:db

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.AUTH_DB_TEST === '1';
const SCRATCH_NAME = /test|scratch/i;
const skip = ENABLED ? false : 'set AUTH_DB_TEST=1 and point DB_* at a scratch database to run';

const db = require('../db');
const quizData = require('../quiz-data');
const { migrate } = require('../migrate');

// The quiz seeded by 0008_seed_real_quiz.sql.
const SEEDED_QUIZ = 101;
const SEEDED_QUESTIONS = 20;
const SEEDED_PARTIES = 8;

before(async () => {
  if (!ENABLED) return;
  const name = process.env.DB_NAME || '';
  if (!SCRATCH_NAME.test(name)) {
    throw new Error('refusing to run: DB_NAME must contain "test" or "scratch"');
  }
  await migrate({ log: () => {}, warn: () => {} });
});

after(async () => {
  if (!ENABLED) return;
  await db.closePool();
});

// A playable quiz (one question, one party with a stance), inserted without naming `published`.
async function newQuiz() {
  const [quiz] = await db.write('INSERT INTO quizzes (title) VALUES (?)', ['Quiz testowy']);
  const [[party]] = await db.query('SELECT id FROM parties ORDER BY id LIMIT 1');
  await db.write('INSERT INTO quiz_parties (quiz_id, party_id) VALUES (?, ?)', [
    quiz.insertId,
    party.id,
  ]);
  const [question] = await db.write(
    'INSERT INTO questions (quiz_id, sort_order, text, weight, source_label) VALUES (?, 1, ?, 2, ?)',
    [quiz.insertId, 'Pytanie?', 'Źródło'],
  );
  await db.write(
    'INSERT INTO positions (question_id, party_id, stance, source_label, source_date) VALUES (?, ?, ?, ?, ?)',
    [question.insertId, party.id, 'za', 'Źródło', '2025-03-05'],
  );
  return quiz.insertId;
}

const deleteQuiz = (id) => db.write('DELETE FROM quizzes WHERE id = ?', [id]);
const listedIds = async () => (await quizData.listQuizzes()).map((quiz) => quiz.id);

test(
  'the seeded quiz is published by the migrations and all readers return it',
  { skip },
  async () => {
    const [[row]] = await db.query('SELECT published FROM quizzes WHERE id = ?', [SEEDED_QUIZ]);
    assert.deepEqual({ ...row }, { published: 1 });

    const listed = (await quizData.listQuizzes()).find((quiz) => quiz.id === SEEDED_QUIZ);
    assert.equal(listed.questionCount, SEEDED_QUESTIONS);
    const quiz = await quizData.getQuiz(SEEDED_QUIZ);
    assert.equal(quiz.questions.length, SEEDED_QUESTIONS);
    assert.equal(quiz.parties.length, SEEDED_PARTIES);
    const scoring = await quizData.getScoringData(SEEDED_QUIZ);
    assert.equal(scoring.questions.length, SEEDED_QUESTIONS);
    assert.equal(scoring.parties.length, SEEDED_PARTIES);
  },
);

test('a new quiz is a draft that no reader returns until it is published', { skip }, async () => {
  const id = await newQuiz();
  try {
    const [[row]] = await db.query('SELECT published, version FROM quizzes WHERE id = ?', [id]);
    assert.deepEqual({ ...row }, { published: 0, version: 1 });
    assert.ok(!(await listedIds()).includes(id));
    assert.equal(await quizData.getQuiz(id), null);
    assert.equal(await quizData.getScoringData(id), null);

    // The same quiz appears once published, so the flag alone is what hid it.
    await db.write('UPDATE quizzes SET published = 1 WHERE id = ?', [id]);
    assert.ok((await listedIds()).includes(id));
    assert.equal((await quizData.getQuiz(id)).questions.length, 1);
    assert.equal((await quizData.getScoringData(id)).questions.length, 1);
  } finally {
    await deleteQuiz(id);
  }
});

// As after a deploy whose connection dropped between a schema change and its schema_migrations row.
test(
  'the role and publishing migrations can run again without changing data',
  { skip },
  async () => {
    const names = [
      '0013_add_user_role.sql',
      '0014_add_quiz_publishing.sql',
      '0015_quizzes_draft_by_default.sql',
    ];
    const draft = await newQuiz();
    try {
      await db.write('DELETE FROM schema_migrations WHERE name IN (?)', [names]);
      assert.deepEqual(await migrate({ log: () => {}, warn: () => {} }), names);
      const listed = await listedIds();
      assert.ok(listed.includes(SEEDED_QUIZ));
      assert.ok(!listed.includes(draft), 'a draft stays a draft');
      const later = await newQuiz();
      try {
        assert.ok(!(await listedIds()).includes(later), 'new quizzes are still drafts');
      } finally {
        await deleteQuiz(later);
      }
    } finally {
      await deleteQuiz(draft);
    }
  },
);

test('a new account is an ordinary user', { skip }, async () => {
  const [[column]] = await db.query(
    'SELECT COLUMN_DEFAULT AS value FROM information_schema.COLUMNS ' +
      "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'",
  );
  assert.match(column.value, /^'?user'?$/); // MariaDB quotes the default, MySQL does not
});
