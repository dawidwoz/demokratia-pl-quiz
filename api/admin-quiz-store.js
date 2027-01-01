'use strict';

// All SQL of the admin panel (change admin-quiz-management, S-05). Each operation runs in one transaction.
// Writes lock the quiz row first, so two saves of one quiz run one after the other, and every check comes
// before the first write. Results: { status: 'ok', quiz } or { status: <refusal> }, where a refusal is
// 'not_found', 'quiz_changed' (stale version), 'invalid_request', 'quiz_published' (structure change of a
// published quiz) or 'not_publishable' (with `problems`).
//
// Deleting a question deletes its stances (ON DELETE CASCADE). So questions are updated in place by id, and
// only those the caller names in removedQuestionIds are deleted. Never use REPLACE, ON DUPLICATE KEY
// UPDATE or delete-and-reinsert here.

const db = require('./db');
const { publishProblems } = require('./quiz-rules');

// Larger than any real sort_order: moves rows out of the way of UNIQUE (quiz_id, sort_order).
const ORDER_OFFSET = 1000000;

const isoTime = (seconds) => new Date(Number(seconds) * 1000).toISOString();

async function listQuizzes() {
  const [rows] = await db.query(
    'SELECT q.id, q.title, q.published, UNIX_TIMESTAMP(q.updated_at) AS updated_at, ' +
      '(SELECT COUNT(*) FROM questions qs WHERE qs.quiz_id = q.id) AS question_count, ' +
      '(SELECT COUNT(*) FROM quiz_parties qp WHERE qp.quiz_id = q.id) AS party_count ' +
      'FROM quizzes q ORDER BY q.id',
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    published: Boolean(row.published),
    questionCount: Number(row.question_count),
    partyCount: Number(row.party_count),
    updatedAt: isoTime(row.updated_at),
  }));
}

async function listParties() {
  const [rows] = await db.query('SELECT id, name FROM parties ORDER BY id');
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

async function readPartyIds(tx, quizId) {
  const [rows] = await tx.query(
    'SELECT party_id FROM quiz_parties WHERE quiz_id = ? ORDER BY party_id',
    [quizId],
  );
  return rows.map((row) => row.party_id);
}

// -> the quiz as the panel edits it, or null.
async function readQuiz(tx, id) {
  const [[quiz]] = await tx.query(
    'SELECT id, title, description, published, version, UNIX_TIMESTAMP(updated_at) AS updated_at ' +
      'FROM quizzes WHERE id = ?',
    [id],
  );
  if (!quiz) return null;
  const [questions] = await tx.query(
    'SELECT id, text, weight, source_label, source_url, ' +
      "DATE_FORMAT(source_date, '%Y-%m-%d') AS source_date " +
      'FROM questions WHERE quiz_id = ? ORDER BY sort_order',
    [id],
  );
  const partyIds = await readPartyIds(tx, id);
  const [positions] = await tx.query(
    'SELECT pos.question_id, pos.party_id FROM positions pos ' +
      'JOIN questions q ON q.id = pos.question_id WHERE q.quiz_id = ?',
    [id],
  );
  const stances = positions.map((row) => ({ questionId: row.question_id, partyId: row.party_id }));
  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description ?? '',
    published: Boolean(quiz.published),
    version: quiz.version,
    updatedAt: isoTime(quiz.updated_at),
    partyIds,
    questions: questions.map((row) => ({
      id: row.id,
      text: row.text,
      weight: row.weight,
      source: { label: row.source_label, url: row.source_url, date: row.source_date },
      // Everything that deleting the question would delete, also stances of parties outside the quiz.
      stanceCount: stances.filter((stance) => stance.questionId === row.id).length,
    })),
    problems: publishProblems({ questionIds: questions.map((row) => row.id), partyIds, stances }),
  };
}

// The transaction gives one consistent snapshot of the quiz, its questions and its stances.
async function getQuiz(id) {
  return db.transaction((tx) => readQuiz(tx, id));
}

async function partiesExist(tx, partyIds) {
  if (partyIds.length === 0) return true;
  const [rows] = await tx.query('SELECT id FROM parties WHERE id IN (?)', [partyIds]);
  return rows.length === partyIds.length;
}

async function addParties(tx, quizId, partyIds) {
  if (partyIds.length === 0) return;
  await tx.query('INSERT INTO quiz_parties (quiz_id, party_id) VALUES ?', [
    partyIds.map((partyId) => [quizId, partyId]),
  ]);
}

const questionValues = ({ text, weight, source }) => [
  text,
  weight,
  source.label,
  source.url,
  source.date,
];

async function addQuestion(tx, quizId, sortOrder, question) {
  await tx.query(
    'INSERT INTO questions (quiz_id, sort_order, text, weight, source_label, source_url, source_date) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
    [quizId, sortOrder, ...questionValues(question)],
  );
}

// input: { title, description, partyIds, questions: [{ id: null, text, weight, source }] }, validated.
async function createQuiz(input) {
  return db.transaction(async (tx) => {
    if (input.questions.some((question) => question.id !== null)) {
      return { status: 'invalid_request' };
    }
    if (!(await partiesExist(tx, input.partyIds))) return { status: 'invalid_request' };
    const [inserted] = await tx.query(
      'INSERT INTO quizzes (title, description, published) VALUES (?, ?, 0)',
      [input.title, input.description],
    );
    const id = inserted.insertId;
    await addParties(tx, id, input.partyIds);
    for (const [index, question] of input.questions.entries()) {
      await addQuestion(tx, id, index + 1, question);
    }
    return { status: 'ok', quiz: await readQuiz(tx, id) };
  });
}

// -> the locked row, or the refusal to return.
async function lockQuiz(tx, id, version) {
  const [[row]] = await tx.query('SELECT published, version FROM quizzes WHERE id = ? FOR UPDATE', [
    id,
  ]);
  if (!row) return { refusal: { status: 'not_found' } };
  if (row.version !== version) return { refusal: { status: 'quiz_changed' } };
  return { published: Boolean(row.published) };
}

// input: as for createQuiz, plus version and removedQuestionIds; questions may carry an id of this quiz.
async function saveQuiz(id, input) {
  return db.transaction(async (tx) => {
    const { refusal, published } = await lockQuiz(tx, id, input.version);
    if (refusal) return refusal;

    const [storedRows] = await tx.query('SELECT id FROM questions WHERE quiz_id = ?', [id]);
    const stored = new Set(storedRows.map((row) => row.id));
    const kept = input.questions.map((question) => question.id).filter((value) => value !== null);
    const named = new Set([...kept, ...input.removedQuestionIds]);
    // Every stored question must be either sent or named as removed, and nothing else may be named: a
    // form that lost a question must not delete its stances silently.
    if (named.size !== kept.length + input.removedQuestionIds.length) {
      return { status: 'invalid_request' };
    }
    if (named.size !== stored.size || [...named].some((value) => !stored.has(value))) {
      return { status: 'invalid_request' };
    }
    if (!(await partiesExist(tx, input.partyIds))) return { status: 'invalid_request' };

    const storedParties = await readPartyIds(tx, id);
    const addedParties = input.partyIds.filter((value) => !storedParties.includes(value));
    const droppedParties = storedParties.filter((value) => !input.partyIds.includes(value));
    const structureChanged =
      kept.length !== input.questions.length ||
      input.removedQuestionIds.length > 0 ||
      addedParties.length > 0 ||
      droppedParties.length > 0;
    if (published && structureChanged) return { status: 'quiz_published' };

    if (input.removedQuestionIds.length > 0) {
      await tx.query('DELETE FROM questions WHERE quiz_id = ? AND id IN (?)', [
        id,
        input.removedQuestionIds,
      ]);
    }
    await tx.query('UPDATE questions SET sort_order = sort_order + ? WHERE quiz_id = ?', [
      ORDER_OFFSET,
      id,
    ]);
    for (const [index, question] of input.questions.entries()) {
      if (question.id === null) await addQuestion(tx, id, index + 1, question);
      else {
        await tx.query(
          'UPDATE questions SET sort_order = ?, text = ?, weight = ?, source_label = ?, ' +
            'source_url = ?, source_date = ? WHERE id = ? AND quiz_id = ?',
          [index + 1, ...questionValues(question), question.id, id],
        );
      }
    }
    // Stances of a dropped party stay in the database; the public result ignores them.
    if (droppedParties.length > 0) {
      await tx.query('DELETE FROM quiz_parties WHERE quiz_id = ? AND party_id IN (?)', [
        id,
        droppedParties,
      ]);
    }
    await addParties(tx, id, addedParties);
    await tx.query(
      'UPDATE quizzes SET title = ?, description = ?, version = version + 1, updated_at = NOW() ' +
        'WHERE id = ?',
      [input.title, input.description, id],
    );
    return { status: 'ok', quiz: await readQuiz(tx, id) };
  });
}

// Repeating the current state changes nothing and succeeds.
async function setPublished(id, { version, published }) {
  return db.transaction(async (tx) => {
    const locked = await lockQuiz(tx, id, version);
    if (locked.refusal) return locked.refusal;
    const quiz = await readQuiz(tx, id);
    if (locked.published === published) return { status: 'ok', quiz };
    if (published && quiz.problems.length > 0) {
      return { status: 'not_publishable', problems: quiz.problems };
    }
    await tx.query(
      'UPDATE quizzes SET published = ?, version = version + 1, updated_at = NOW() WHERE id = ?',
      [published ? 1 : 0, id],
    );
    return { status: 'ok', quiz: await readQuiz(tx, id) };
  });
}

module.exports = { listQuizzes, listParties, getQuiz, createQuiz, saveQuiz, setPublished };
