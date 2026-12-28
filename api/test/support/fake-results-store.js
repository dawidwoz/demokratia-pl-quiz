'use strict';

// In-memory stand-in for results-store.js, shared by the results service and route tests. Behaves like
// the real store where it matters: owner-only reads and deletes, newest first, at most MAX_PER_QUIZ
// per user and quiz, expired rows hidden. No database needed. (This file lives in test/ so node --test
// also runs it; it defines no tests.)

const config = require('../../results-config');

function createFakeResultsStore() {
  let nextId = 1;
  const rows = new Map(); // id -> { ...SavedResult, userId, consentVersion, expired }
  const saved = []; // every saveResult() input, exactly as received (to prove what is stored)
  const log = []; // names of store calls
  const record = (name) => log.push(name);

  function failIfAsked() {
    if (store.failWith) {
      const error = store.failWith;
      store.failWith = null;
      throw error;
    }
  }

  const view = ({ id, quizId, quizTitle, savedAt, answered, total, parties }) => ({
    id,
    quizId,
    quizTitle,
    savedAt,
    answered,
    total,
    parties: parties.map((party) => ({ ...party })),
  });

  const store = {
    rows,
    saved,
    log,
    failWith: null, // set to an Error to make the next call of any method throw it
    expire(id) {
      rows.get(id).expired = true;
    },
    async saveResult(input) {
      record('saveResult');
      failIfAsked();
      saved.push(input);
      const id = nextId++;
      rows.set(id, {
        id,
        userId: input.userId,
        quizId: input.quizId,
        quizTitle: input.quizTitle,
        savedAt: new Date(Date.UTC(2026, 10, 29, 10, 0, id)).toISOString(),
        answered: input.answered,
        total: input.total,
        parties: input.parties.map(({ id: partyId, name, percent, counted }) => ({
          id: partyId,
          name,
          percent,
          counted,
        })),
        consentVersion: input.consentVersion,
        expired: false,
      });
      const mine = [...rows.values()]
        .filter((row) => row.userId === input.userId && row.quizId === input.quizId)
        .sort((a, b) => b.id - a.id);
      for (const row of mine.slice(config.MAX_PER_QUIZ)) rows.delete(row.id);
      return view(rows.get(id));
    },
    async listResults(userId) {
      record('listResults');
      failIfAsked();
      return [...rows.values()]
        .filter((row) => row.userId === userId && !row.expired)
        .sort((a, b) => b.id - a.id)
        .map(view);
    },
    async getResult(userId, id) {
      record('getResult');
      failIfAsked();
      const row = rows.get(id);
      return row && row.userId === userId && !row.expired ? view(row) : null;
    },
    async deleteResult(userId, id) {
      record('deleteResult');
      failIfAsked();
      const row = rows.get(id);
      if (!row || row.userId !== userId) return false;
      rows.delete(id);
      return true;
    },
    async purgeExpired() {
      record('purgeExpired');
      let removed = 0;
      for (const [id, row] of rows) {
        if (row.expired) {
          rows.delete(id);
          removed += 1;
        }
      }
      return { results: removed };
    },
  };
  return store;
}

// Quiz data with the shape of quiz-data.js: four questions of weight 1; party A always 'za', party B
// always 'przeciw', party C no stance at all.
function fakeQuizData() {
  const positions = (stance) => ({ 1: stance, 2: stance, 3: stance, 4: stance });
  return {
    calls: 0,
    async listQuizzes() {
      return [
        { id: 1, title: 'Quiz testowy', description: null, isSample: false, questionCount: 4 },
      ];
    },
    async getQuiz(id) {
      if (id !== 1) return null;
      return { id: 1, title: 'Quiz testowy', isSample: false, questions: [], parties: [] };
    },
    async getScoringData(id) {
      this.calls += 1;
      if (id !== 1) return null;
      return {
        title: 'Quiz testowy',
        questions: [1, 2, 3, 4].map((n) => ({ id: n, weight: 1 })),
        parties: [
          { id: 1, name: 'A', positions: positions('za') },
          { id: 2, name: 'B', positions: positions('przeciw') },
          { id: 3, name: 'C', positions: {} },
        ],
        details: [],
      };
    },
  };
}

module.exports = { createFakeResultsStore, fakeQuizData };
