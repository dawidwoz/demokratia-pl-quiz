'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  LIMITS,
  checkText,
  checkUrl,
  checkDate,
  checkWeight,
  publishProblems,
} = require('../quiz-rules');

const TODAY = '2026-12-28';

test('text is required and its limit counts characters, not UTF-16 units', () => {
  assert.equal(checkText('', 5), 'required');
  assert.equal(checkText('  \n', 5), 'required');
  assert.equal(checkText(undefined, 5), 'required');
  assert.equal(checkText('zażół', 5), null);
  assert.equal(checkText('😀'.repeat(5), 5), null);
  assert.equal(checkText('zażółć', 5), 'too_long');
});

test('a URL is optional, http(s) only and limited', () => {
  for (const value of [undefined, null, 'https://sejm.gov.pl/a', 'http://x.pl', 'HTTPS://x.pl']) {
    assert.equal(checkUrl(value), null);
  }
  for (const value of ['', 'sejm.gov.pl', 'https://', 'javascript:alert(1)', 'ftp://x.pl', 7]) {
    assert.equal(checkUrl(value), 'invalid_url');
  }
  // new URL() accepts these, but as a link they lead to a page of our own site.
  for (const value of ['https:sejm.gov.pl/x', 'https:/sejm.gov.pl/x']) {
    assert.equal(checkUrl(value), 'invalid_url');
  }
  const base = 'https://x.pl/';
  assert.equal(checkUrl(base + 'a'.repeat(LIMITS.sourceUrl - base.length)), null);
  assert.equal(checkUrl(base + 'a'.repeat(LIMITS.sourceUrl - base.length + 1)), 'too_long');
});

test('a date is required, must exist and may be today but not later', () => {
  for (const value of [undefined, null, '']) assert.equal(checkDate(value, TODAY), 'required');
  for (const value of ['2026-02-30', '28.12.2026', '2026-1-1', 20261228]) {
    assert.equal(checkDate(value, TODAY), 'invalid_date');
  }
  assert.equal(checkDate(TODAY, TODAY), null);
  assert.equal(checkDate('2026-12-29', TODAY), 'future_date');
});

test('a weight is a whole number from 1 to 3', () => {
  for (const value of [1, 2, 3]) assert.equal(checkWeight(value), null);
  for (const value of [0, 4, 1.5, '2', null, undefined]) {
    assert.equal(checkWeight(value), 'invalid_weight');
  }
});

// Eight questions, two parties; each party has a stance on every question.
function completeQuiz() {
  const questionIds = [1, 2, 3, 4, 5, 6, 7, 8];
  const partyIds = [10, 20];
  return {
    questionIds,
    partyIds,
    stances: questionIds.flatMap((questionId) =>
      partyIds.map((partyId) => ({ questionId, partyId })),
    ),
  };
}

test('a complete quiz has no publication problems', () => {
  assert.deepEqual(publishProblems(completeQuiz()), []);
  // The minimum: one stance per question and one per party is enough.
  const sparse = completeQuiz();
  sparse.stances = sparse.questionIds.map((questionId) => ({
    questionId,
    partyId: questionId === 1 ? 20 : 10,
  }));
  assert.deepEqual(publishProblems(sparse), []);
});

test('each publication problem is reported with what it concerns', () => {
  const short = completeQuiz();
  short.questionIds = short.questionIds.slice(0, 7);
  assert.deepEqual(publishProblems(short), [{ code: 'too_few_questions' }]);

  const oneParty = completeQuiz();
  oneParty.partyIds = [10];
  assert.deepEqual(publishProblems(oneParty), [{ code: 'too_few_parties' }]);

  const bareQuestion = completeQuiz();
  bareQuestion.stances = bareQuestion.stances.filter((stance) => stance.questionId !== 3);
  assert.deepEqual(publishProblems(bareQuestion), [
    { code: 'question_without_stance', questionId: 3 },
  ]);

  const bareParty = completeQuiz();
  bareParty.stances = bareParty.stances.filter((stance) => stance.partyId !== 20);
  assert.deepEqual(publishProblems(bareParty), [{ code: 'party_without_stance', partyId: 20 }]);
});

test('stances of parties outside the quiz do not count', () => {
  const quiz = completeQuiz();
  quiz.stances = quiz.stances.map((stance) =>
    stance.questionId === 5 ? { ...stance, partyId: 99 } : stance,
  );
  assert.deepEqual(publishProblems(quiz), [{ code: 'question_without_stance', questionId: 5 }]);
});
