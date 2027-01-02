'use strict';

// Real-SQL checks for admin-quiz-store.js against a SCRATCH MariaDB/MySQL database. Opt-in: skipped
// unless AUTH_DB_TEST=1, and it refuses to run when DB_NAME does not look like a scratch database (it
// applies migrations and writes quizzes, which it deletes again). CI runs this file with
// `npm run test:db`; for PowerShell see quiz-data.db.test.js.

const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const ENABLED = process.env.AUTH_DB_TEST === '1';
const SCRATCH_NAME = /test|scratch/i;
const skip = ENABLED ? false : 'set AUTH_DB_TEST=1 and point DB_* at a scratch database to run';

const db = require('../db');
const store = require('../admin-quiz-store');
const quizData = require('../quiz-data');
const { migrate } = require('../migrate');

const SEEDED_QUIZ = 101; // 0008_seed_real_quiz.sql
const created = [];
const createdParties = [];

before(async () => {
  if (!ENABLED) return;
  if (!SCRATCH_NAME.test(process.env.DB_NAME || '')) {
    throw new Error('refusing to run: DB_NAME must contain "test" or "scratch"');
  }
  await migrate({ log: () => {}, warn: () => {} });
});

afterEach(async () => {
  while (created.length > 0) {
    await db.write('DELETE FROM quizzes WHERE id = ?', [created.pop()]);
  }
  while (createdParties.length > 0) {
    await db.write('DELETE FROM parties WHERE id = ?', [createdParties.pop()]);
  }
});

after(async () => {
  if (ENABLED) await db.closePool();
});

const question = (n, extra = {}) => ({
  id: null,
  text: `Pytanie ${n}?`,
  weight: 2,
  source: { label: `Źródło ${n}`, url: null, date: '2026-01-02' },
  ...extra,
});

// A draft with `count` questions and two parties; each party has a stance on every question.
async function newQuiz(count = 8) {
  const partyIds = (await store.listParties()).slice(0, 2).map((party) => party.id);
  const { status, quiz } = await store.createQuiz({
    title: 'Quiz testowy',
    description: null,
    partyIds,
    questions: Array.from({ length: count }, (_, index) => question(index + 1)),
  });
  assert.equal(status, 'ok');
  created.push(quiz.id);
  for (const { id } of quiz.questions) {
    for (const partyId of partyIds) await addStance(id, partyId);
  }
  return store.getQuiz(quiz.id);
}

const addStance = (questionId, partyId) =>
  db.write(
    'INSERT INTO positions (question_id, party_id, stance, justification, source_label, source_date) ' +
      "VALUES (?, ?, 'za', ?, 'Źródło', '2026-01-02')",
    [questionId, partyId, `uzasadnienie ${questionId}/${partyId}`],
  );

async function stancesOf(quizId) {
  const [rows] = await db.query(
    'SELECT pos.* FROM positions pos JOIN questions q ON q.id = pos.question_id ' +
      'WHERE q.quiz_id = ? ORDER BY pos.question_id, pos.party_id',
    [quizId],
  );
  return rows.map((row) => ({ ...row }));
}

// What the panel sends back for an unchanged quiz.
const inputOf = (quiz, extra = {}) => ({
  title: quiz.title,
  description: quiz.description || null,
  partyIds: quiz.partyIds,
  questions: quiz.questions.map(({ id, text, weight, source }) => ({ id, text, weight, source })),
  version: quiz.version,
  removedQuestionIds: [],
  ...extra,
});

async function publish(quiz) {
  const result = await store.setPublished(quiz.id, { version: quiz.version, published: true });
  assert.equal(result.status, 'ok');
  return result.quiz;
}

test('create stores a draft with its questions in order', { skip }, async () => {
  const quiz = await newQuiz(3);
  assert.deepEqual([quiz.published, quiz.version], [false, 1]);
  assert.deepEqual(
    quiz.questions.map(({ text, stanceCount, source }) => [text, stanceCount, source.date]),
    [1, 2, 3].map((n) => [`Pytanie ${n}?`, 2, '2026-01-02']),
  );
  assert.deepEqual(quiz.problems, [{ code: 'too_few_questions' }]);
  const listed = (await store.listQuizzes()).find((row) => row.id === quiz.id);
  assert.deepEqual([listed.questionCount, listed.partyCount, listed.published], [3, 2, false]);
  assert.ok(Math.abs(Date.parse(listed.updatedAt) - Date.now()) < 60 * 60 * 1000);
  assert.equal(await quizData.getQuiz(quiz.id), null, 'the public API does not show a draft');
});

test('create refuses an unknown party or a question id, and stores nothing', { skip }, async () => {
  const countQuizzes = async () => (await store.listQuizzes()).length;
  const before = await countQuizzes();
  const base = { title: 'X', description: null, partyIds: [], questions: [] };
  for (const extra of [{ partyIds: [999999999] }, { questions: [question(1, { id: 1 })] }]) {
    assert.deepEqual(await store.createQuiz({ ...base, ...extra }), { status: 'invalid_request' });
  }
  assert.equal(await countQuizzes(), before);
});

test('saving text, weight, source and order keeps the ids and every stance', { skip }, async () => {
  const quiz = await newQuiz();
  const before = await stancesOf(quiz.id);
  const input = inputOf(quiz, { title: 'Nowy tytuł', description: 'Opis' });
  input.questions = input.questions.reverse().map((item, index) => ({
    ...item,
    text: `Zmienione ${index}`,
    weight: 3,
    source: { label: 'Nowe źródło', url: 'https://sejm.gov.pl/', date: '2026-02-03' },
  }));
  const { status, quiz: saved } = await store.saveQuiz(quiz.id, input);
  assert.equal(status, 'ok');
  assert.deepEqual(inputOf(saved), { ...input, version: quiz.version + 1 });
  assert.deepEqual(await stancesOf(quiz.id), before);
});

test(
  'a question added to a draft gets an id, and a removed one takes its stances',
  { skip },
  async () => {
    const quiz = await newQuiz();
    const [removed, ...rest] = inputOf(quiz).questions;
    const { status, quiz: saved } = await store.saveQuiz(
      quiz.id,
      inputOf(quiz, { questions: [question('nowe'), ...rest], removedQuestionIds: [removed.id] }),
    );
    assert.equal(status, 'ok');
    assert.deepEqual(
      saved.questions.slice(1).map((item) => item.id),
      rest.map((item) => item.id),
    );
    assert.equal(saved.questions[0].stanceCount, 0);
    const stances = await stancesOf(quiz.id);
    assert.equal(stances.length, rest.length * 2);
    assert.ok(stances.every((stance) => stance.question_id !== removed.id));
  },
);

test(
  'a question that is neither sent nor listed as removed refuses the save',
  { skip },
  async () => {
    const quiz = await newQuiz();
    const other = await newQuiz(1);
    const before = await stancesOf(quiz.id);
    const input = inputOf(quiz, { title: 'Nie zapisuj' });
    const [first, ...rest] = input.questions;
    for (const extra of [
      { questions: rest },
      { questions: [{ ...first, id: other.questions[0].id }, ...rest] },
      { removedQuestionIds: [other.questions[0].id] },
      { removedQuestionIds: [first.id] }, // sent and removed at once
      { questions: [first, first, ...rest] },
      { partyIds: [999999999] },
    ]) {
      assert.deepEqual(await store.saveQuiz(quiz.id, { ...input, ...extra }), {
        status: 'invalid_request',
      });
    }
    assert.deepEqual(await store.getQuiz(quiz.id), quiz);
    assert.deepEqual(await stancesOf(quiz.id), before);
  },
);

test('an error in the middle of a save rolls everything back', { skip }, async () => {
  const quiz = await newQuiz();
  const before = await stancesOf(quiz.id);
  const [removed, ...rest] = inputOf(quiz).questions;
  // The service refuses this weight; here it makes the last UPDATE fail on the CHECK constraint, after the
  // removal and the reordering have already run.
  rest[rest.length - 1] = { ...rest.at(-1), weight: 9 };
  await assert.rejects(
    store.saveQuiz(quiz.id, inputOf(quiz, { questions: rest, removedQuestionIds: [removed.id] })),
  );
  assert.deepEqual(await store.getQuiz(quiz.id), quiz);
  assert.deepEqual(await stancesOf(quiz.id), before);
});

test('the second of two saves with one version changes nothing', { skip }, async () => {
  const quiz = await newQuiz();
  const results = await Promise.all(
    ['A', 'B'].map((title) => store.saveQuiz(quiz.id, inputOf(quiz, { title }))),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), ['ok', 'quiz_changed']);
  const winner = results.find((result) => result.status === 'ok').quiz;
  assert.deepEqual(await store.getQuiz(quiz.id), winner);
  assert.equal(winner.version, quiz.version + 1);
  const stale = await store.setPublished(quiz.id, { version: quiz.version, published: true });
  assert.deepEqual(stale, { status: 'quiz_changed' });
  assert.deepEqual(await store.saveQuiz(999999999, inputOf(quiz)), { status: 'not_found' });
});

test('dropping a party from a draft keeps its stances in the database', { skip }, async () => {
  const quiz = await newQuiz();
  const before = await stancesOf(quiz.id);
  const [kept] = quiz.partyIds;
  const { quiz: saved } = await store.saveQuiz(quiz.id, inputOf(quiz, { partyIds: [kept] }));
  assert.deepEqual(saved.partyIds, [kept]);
  assert.deepEqual(saved.problems, [{ code: 'too_few_parties' }]);
  assert.deepEqual(await stancesOf(quiz.id), before);
});

test('each publication problem blocks publishing', { skip }, async () => {
  const refusedWith = async (quiz, problems) => {
    const result = await store.setPublished(quiz.id, { version: quiz.version, published: true });
    assert.deepEqual(result, { status: 'not_publishable', problems });
    assert.equal(await quizData.getQuiz(quiz.id), null);
  };
  await refusedWith(await newQuiz(7), [{ code: 'too_few_questions' }]);

  const oneParty = await newQuiz();
  const saved = await store.saveQuiz(
    oneParty.id,
    inputOf(oneParty, { partyIds: oneParty.partyIds.slice(0, 1) }),
  );
  await refusedWith(saved.quiz, [{ code: 'too_few_parties' }]);

  const bareQuestion = await newQuiz();
  const questionId = bareQuestion.questions[2].id;
  await db.write('DELETE FROM positions WHERE question_id = ?', [questionId]);
  await refusedWith(bareQuestion, [{ code: 'question_without_stance', questionId }]);

  const bareParty = await newQuiz();
  const partyId = bareParty.partyIds[1];
  await db.write(
    'DELETE pos FROM positions pos JOIN questions q ON q.id = pos.question_id ' +
      'WHERE q.quiz_id = ? AND pos.party_id = ?',
    [bareParty.id, partyId],
  );
  await refusedWith(bareParty, [{ code: 'party_without_stance', partyId }]);
});

test(
  'a published quiz accepts content changes and refuses structure changes',
  { skip },
  async () => {
    const quiz = await publish(await newQuiz());
    assert.ok((await quizData.getQuiz(quiz.id)) !== null);
    const input = inputOf(quiz);
    const [first, ...rest] = input.questions;
    const thirdParty = (await store.listParties())[2].id;
    for (const extra of [
      { questions: [...input.questions, question('nowe')] },
      { questions: rest, removedQuestionIds: [first.id] },
      { partyIds: quiz.partyIds.slice(0, 1) },
      { partyIds: [...quiz.partyIds, thirdParty] },
    ]) {
      assert.deepEqual(await store.saveQuiz(quiz.id, { ...input, ...extra }), {
        status: 'quiz_published',
      });
    }
    assert.deepEqual(await store.getQuiz(quiz.id), quiz);

    const edited = await store.saveQuiz(
      quiz.id,
      inputOf(quiz, { questions: [...rest, { ...first, text: 'Poprawione?', weight: 1 }] }),
    );
    assert.equal(edited.status, 'ok');
    assert.equal(edited.quiz.published, true);
    assert.equal((await quizData.getQuiz(quiz.id)).questions.at(-1).text, 'Poprawione?');
  },
);

test('the seeded quiz can be unpublished and published again', { skip }, async () => {
  const quiz = await store.getQuiz(SEEDED_QUIZ);
  assert.deepEqual([quiz.published, quiz.problems], [true, []]);
  const hidden = await store.setPublished(quiz.id, { version: quiz.version, published: false });
  try {
    assert.equal(hidden.status, 'ok');
    assert.equal(await quizData.getQuiz(SEEDED_QUIZ), null);
  } finally {
    await publish(hidden.quiz ?? quiz);
  }
  assert.ok((await quizData.getQuiz(SEEDED_QUIZ)) !== null);
  const again = await store.getQuiz(SEEDED_QUIZ);
  const repeated = await store.setPublished(quiz.id, { version: again.version, published: true });
  assert.deepEqual(repeated, { status: 'ok', quiz: again }, 'repeating it changes nothing');
});

// --------------------------------------------------------------- stances

const position = (partyId, extra = {}) => ({
  partyId,
  stance: 'przeciw',
  justification: `nowe uzasadnienie ${partyId}`,
  source: { label: 'Nowe źródło', url: 'https://sejm.gov.pl/', date: '2026-02-03' },
  ...extra,
});
const stanceInput = (quiz, positions, removedPartyIds = []) => ({
  version: quiz.version,
  positions,
  removedPartyIds,
});

test('one save adds, changes and removes stances of one question only', { skip }, async () => {
  const draft = await newQuiz();
  const [first, second] = draft.partyIds;
  const third = (await store.listParties())[2].id;
  const { quiz } = await store.saveQuiz(
    draft.id,
    inputOf(draft, { partyIds: [first, second, third] }),
  );
  const questionId = quiz.questions[1].id;
  const before = await store.getPositions(quiz.id);
  assert.deepEqual(
    before.parties.map((party) => party.id),
    [first, second, third],
  );
  assert.equal(before.positions.length, 16);

  const saved = await store.savePositions(
    quiz.id,
    questionId,
    stanceInput(quiz, [position(first), position(third, { stance: 'wstrzymuje' })], [second]),
  );
  const { status, ...after } = saved;
  assert.equal(status, 'ok');
  assert.equal(after.quiz.version, quiz.version + 1);
  assert.deepEqual(after, await store.getPositions(quiz.id));
  assert.deepEqual(
    after.positions.filter((row) => row.questionId === questionId),
    [position(first), position(third, { stance: 'wstrzymuje' })].map((row) => ({
      questionId,
      ...row,
    })),
  );
  const others = ({ positions }) => positions.filter((row) => row.questionId !== questionId);
  assert.deepEqual(others(after), others(before));
  assert.equal(await store.getPositions(999999999), null);
});

test('a stance save that does not match the stored stances changes nothing', { skip }, async () => {
  const quiz = await newQuiz();
  const other = await newQuiz(1);
  const [first, second] = quiz.partyIds;
  const third = (await store.listParties())[2].id;
  const before = await stancesOf(quiz.id);
  const questionId = quiz.questions[0].id;
  const both = [position(first), position(second)];
  for (const [target, positions, removed] of [
    [questionId, [position(first)], []], // the other stored stance is neither sent nor removed
    [questionId, both, [second]], // sent and removed at once
    [questionId, [...both, position(third)], []], // not a party of this quiz
    [questionId, both, [third]], // nothing to remove
    [other.questions[0].id, both, []], // a question of another quiz
  ]) {
    assert.deepEqual(
      await store.savePositions(quiz.id, target, stanceInput(quiz, positions, removed)),
      { status: 'invalid_request' },
    );
  }
  assert.deepEqual(await store.getQuiz(quiz.id), quiz);
  assert.deepEqual(await stancesOf(quiz.id), before);
});

test('the second of two stance saves with one version changes nothing', { skip }, async () => {
  const quiz = await newQuiz();
  const questionId = quiz.questions[0].id;
  const [first, second] = quiz.partyIds;
  const results = await Promise.all(
    ['za', 'wstrzymuje'].map((stance) =>
      store.savePositions(
        quiz.id,
        questionId,
        stanceInput(quiz, [position(first, { stance }), position(second, { stance })]),
      ),
    ),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), ['ok', 'quiz_changed']);
  const { status, ...winner } = results.find((result) => result.status === 'ok');
  assert.deepEqual(await store.getPositions(quiz.id), winner);
  assert.deepEqual(await store.savePositions(999999999, questionId, stanceInput(quiz, [])), {
    status: 'not_found',
  });
});

test('a published quiz keeps the last stance of a question and of a party', { skip }, async () => {
  const quiz = await publish(await newQuiz());
  const [first, second] = quiz.partyIds;
  const [questionId, ...rest] = quiz.questions.map((item) => item.id);

  // Correcting and removing are fine while the question and the party keep a stance.
  const corrected = await store.savePositions(
    quiz.id,
    questionId,
    stanceInput(quiz, [position(first)], [second]),
  );
  assert.equal(corrected.status, 'ok');
  assert.equal(corrected.quiz.published, true);
  const scoring = await quizData.getScoringData(quiz.id);
  assert.deepEqual(
    scoring.details[0].positions.map(({ partyId, stance }) => [partyId, stance]),
    [[first, 'przeciw']],
  );

  const before = await stancesOf(quiz.id);
  const lastOfQuestion = stanceInput(corrected.quiz, [], [first]);
  assert.deepEqual(await store.savePositions(quiz.id, questionId, lastOfQuestion), {
    status: 'last_stance',
    problems: [{ code: 'question_without_stance', questionId }],
  });
  assert.deepEqual(await stancesOf(quiz.id), before);
  assert.deepEqual(await store.getQuiz(quiz.id), corrected.quiz);

  // Take the second party's stances away until one is left.
  let current = corrected.quiz;
  for (const id of rest.slice(1)) {
    const result = await store.savePositions(
      quiz.id,
      id,
      stanceInput(current, [position(first)], [second]),
    );
    assert.equal(result.status, 'ok');
    current = result.quiz;
  }
  const lastOfParty = stanceInput(current, [position(first)], [second]);
  const almostEmpty = await stancesOf(quiz.id);
  assert.deepEqual(await store.savePositions(quiz.id, rest[0], lastOfParty), {
    status: 'last_stance',
    problems: [{ code: 'party_without_stance', partyId: second }],
  });
  assert.deepEqual(await stancesOf(quiz.id), almostEmpty);

  // In a draft the same save goes through.
  const { quiz: draft } = await store.setPublished(quiz.id, {
    version: current.version,
    published: false,
  });
  const removed = await store.savePositions(quiz.id, rest[0], {
    ...lastOfParty,
    version: draft.version,
  });
  assert.equal(removed.status, 'ok');
  assert.deepEqual(removed.quiz.problems, [{ code: 'party_without_stance', partyId: second }]);
});

test('the stances of a party outside the quiz are hidden and kept', { skip }, async () => {
  const full = await newQuiz();
  const [first, second] = full.partyIds;
  const { quiz } = await store.saveQuiz(full.id, inputOf(full, { partyIds: [first] }));
  const ofSecond = async () =>
    (await stancesOf(quiz.id)).filter((stance) => stance.party_id === second);
  const before = await ofSecond();
  assert.equal(before.length, 8);
  const { parties, positions } = await store.getPositions(quiz.id);
  assert.deepEqual(
    parties.map((party) => party.id),
    [first],
  );
  assert.ok(positions.every((row) => row.partyId === first));

  const questionId = quiz.questions[0].id;
  const saved = await store.savePositions(
    quiz.id,
    questionId,
    stanceInput(quiz, [position(first)]),
  );
  assert.equal(saved.status, 'ok');
  assert.deepEqual(await ofSecond(), before);
});

// --------------------------------------------------------------- parties

test('parties are added and renamed, and a taken name is refused', { skip }, async () => {
  const add = async (name) => {
    const result = await store.createParty(name);
    if (result.status === 'ok') createdParties.push(result.party.id);
    return result;
  };
  const alfa = await add('Testowa Alfa');
  const beta = await add('Testowa Beta');
  assert.deepEqual([alfa.status, alfa.party.name], ['ok', 'Testowa Alfa']);
  assert.ok((await store.listParties()).some((party) => party.id === alfa.party.id));

  const before = await store.listParties();
  assert.deepEqual(await add('Testowa Alfa'), { status: 'duplicate' });
  assert.deepEqual(await add('TESTOWA alfa'), { status: 'duplicate' });
  assert.deepEqual(await store.renameParty(beta.party.id, 'testowa ALFA'), { status: 'duplicate' });
  assert.deepEqual(await store.renameParty(999999999, 'Testowa Gamma'), { status: 'not_found' });
  assert.deepEqual(await store.listParties(), before);

  for (const name of ['Testowa Beta', 'testowa beta', 'Testowa Gamma']) {
    const party = { id: beta.party.id, name };
    assert.deepEqual(await store.renameParty(beta.party.id, name), { status: 'ok', party });
    assert.deepEqual(
      (await store.listParties()).find(({ id }) => id === beta.party.id),
      party,
    );
  }
});
