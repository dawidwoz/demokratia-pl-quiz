'use strict';

// All SQL of the admin panel (changes admin-quiz-management, S-05, and admin-party-positions, S-06). Each
// operation on a quiz runs in one transaction. Writes lock the quiz row first, so two saves of one quiz run
// one after the other, and every check comes before the first write (a refusal is returned, not thrown, so
// it commits). Results: { status: 'ok', ... } or { status: <refusal> }, where a refusal is 'not_found',
// 'quiz_changed' (stale version), 'invalid_request', 'quiz_published' (structure change of a published
// quiz), 'not_publishable' or 'last_stance' (both with `problems`), or 'duplicate' (party name).
//
// Deleting a question deletes its stances (ON DELETE CASCADE). So questions are updated in place by id, and
// only those the caller names in removedQuestionIds are deleted. Never use REPLACE, ON DUPLICATE KEY
// UPDATE or delete-and-reinsert here.

const db = require('./db');
const { publishProblems } = require('./quiz-rules');

const DUPLICATE_KEY = 'ER_DUP_ENTRY';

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

// --------------------------------------------------------------- stances

// -> { quiz, parties, positions } for the stances page, or null. Only parties of the quiz: a party that was
// dropped from it keeps its stances in the database, but they are neither shown nor changed here.
async function readPositions(tx, quizId) {
  const quiz = await readQuiz(tx, quizId);
  if (!quiz) return null;
  const [parties] = await tx.query(
    'SELECT p.id, p.name FROM parties p JOIN quiz_parties qp ON qp.party_id = p.id ' +
      'WHERE qp.quiz_id = ? ORDER BY p.id',
    [quizId],
  );
  const [positions] = await tx.query(
    'SELECT pos.question_id, pos.party_id, pos.stance, pos.justification, pos.source_label, ' +
      "pos.source_url, DATE_FORMAT(pos.source_date, '%Y-%m-%d') AS source_date " +
      'FROM positions pos JOIN questions q ON q.id = pos.question_id ' +
      'JOIN quiz_parties qp ON qp.quiz_id = q.quiz_id AND qp.party_id = pos.party_id ' +
      'WHERE q.quiz_id = ? ORDER BY q.sort_order, pos.party_id',
    [quizId],
  );
  return {
    quiz,
    parties: parties.map((row) => ({ id: row.id, name: row.name })),
    positions: positions.map((row) => ({
      questionId: row.question_id,
      partyId: row.party_id,
      stance: row.stance,
      justification: row.justification,
      source: { label: row.source_label, url: row.source_url, date: row.source_date },
    })),
  };
}

async function getPositions(quizId) {
  return db.transaction((tx) => readPositions(tx, quizId));
}

// Saves the stances of one question. input: { version, positions: [{ partyId, stance, justification,
// source }], removedPartyIds }, validated. Every stored stance of a party of the quiz must be either sent or
// named as removed: a form that lost a party must not delete its stance silently.
async function savePositions(quizId, questionId, { version, positions, removedPartyIds }) {
  return db.transaction(async (tx) => {
    const { refusal, published } = await lockQuiz(tx, quizId, version);
    if (refusal) return refusal;

    const { quiz, positions: storedPositions } = await readPositions(tx, quizId);
    const questionIds = quiz.questions.map((question) => question.id);
    const stored = new Set(
      storedPositions.filter((row) => row.questionId === questionId).map((row) => row.partyId),
    );
    const sent = new Set(positions.map((position) => position.partyId));
    const removed = new Set(removedPartyIds);
    const valid =
      questionIds.includes(questionId) &&
      [...sent].every((partyId) => quiz.partyIds.includes(partyId) && !removed.has(partyId)) &&
      [...removed].every((partyId) => stored.has(partyId)) &&
      [...stored].every((partyId) => sent.has(partyId) || removed.has(partyId));
    if (!valid) return { status: 'invalid_request' };

    // A published quiz always meets the publication rule, and only a removal can break it.
    if (published && removed.size > 0) {
      const kept = storedPositions.filter(
        (row) => row.questionId !== questionId || !removed.has(row.partyId),
      );
      const added = positions.map(({ partyId }) => ({ questionId, partyId }));
      const problems = publishProblems({
        questionIds,
        partyIds: quiz.partyIds,
        stances: [...kept, ...added],
      });
      if (problems.length > 0) return { status: 'last_stance', problems };
    }

    if (removed.size > 0) {
      await tx.query('DELETE FROM positions WHERE question_id = ? AND party_id IN (?)', [
        questionId,
        removedPartyIds,
      ]);
    }
    for (const { partyId, stance, justification, source } of positions) {
      const values = [stance, justification, source.label, source.url, source.date];
      if (stored.has(partyId)) {
        await tx.query(
          'UPDATE positions SET stance = ?, justification = ?, source_label = ?, source_url = ?, ' +
            'source_date = ? WHERE question_id = ? AND party_id = ?',
          [...values, questionId, partyId],
        );
      } else {
        await tx.query(
          'INSERT INTO positions (stance, justification, source_label, source_url, source_date, ' +
            'question_id, party_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [...values, questionId, partyId],
        );
      }
    }
    await tx.query('UPDATE quizzes SET version = version + 1, updated_at = NOW() WHERE id = ?', [
      quizId,
    ]);
    return { status: 'ok', ...(await readPositions(tx, quizId)) };
  });
}

// --------------------------------------------------------------- parties

// The unique key decides what counts as the same name (it ignores case, for example).
async function refuseDuplicate(run) {
  try {
    return await run();
  } catch (error) {
    if (error?.code === DUPLICATE_KEY) return { status: 'duplicate' };
    throw error;
  }
}

async function createParty(name) {
  return refuseDuplicate(async () => {
    const [inserted] = await db.write('INSERT INTO parties (name) VALUES (?)', [name]);
    return { status: 'ok', party: { id: inserted.insertId, name } };
  });
}

// A party is shared by all quizzes, so the new name shows in each of them at once.
async function renameParty(id, name) {
  return refuseDuplicate(() =>
    db.transaction(async (tx) => {
      const [[row]] = await tx.query('SELECT id FROM parties WHERE id = ? FOR UPDATE', [id]);
      if (!row) return { status: 'not_found' };
      await tx.query('UPDATE parties SET name = ? WHERE id = ?', [name, id]);
      return { status: 'ok', party: { id, name } };
    }),
  );
}

module.exports = {
  listQuizzes,
  listParties,
  getQuiz,
  createQuiz,
  saveQuiz,
  setPublished,
  getPositions,
  savePositions,
  createParty,
  renameParty,
};
