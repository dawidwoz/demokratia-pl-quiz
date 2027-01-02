'use strict';

// The rules a quiz must meet, shared by the content validator (content.js) and the admin panel
// (admin-service.js, admin-quiz-store.js). Pure; no I/O. Field checks return a reason code or null, so each
// caller words the message itself.

const MIN_QUESTIONS = 8;
const MIN_PARTIES = 2;

// Characters, as VARCHAR counts them. `description` and MAX_QUESTIONS are limits of the panel only.
const LIMITS = {
  title: 200,
  description: 2000,
  text: 500,
  sourceLabel: 255,
  sourceUrl: 500,
  justification: 1000,
  partyName: 120,
};
const MAX_QUESTIONS = 100;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
// VARCHAR limits count characters, not UTF-16 units.
const textLength = (value) => Array.from(value).length;

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// new URL() also accepts "https:sejm.gov.pl", which as a link would lead to a page of our own site.
function isHttpUrl(value) {
  try {
    new URL(value);
    return /^https?:\/\//i.test(value);
  } catch {
    return false;
  }
}

function checkText(value, max) {
  if (!isText(value)) return 'required';
  return textLength(value) > max ? 'too_long' : null;
}

// Optional: undefined and null are fine.
function checkUrl(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !isHttpUrl(value)) return 'invalid_url';
  return textLength(value) > LIMITS.sourceUrl ? 'too_long' : null;
}

// today: YYYY-MM-DD
function checkDate(value, today) {
  if (value === undefined || value === null || value === '') return 'required';
  if (!isIsoDate(value)) return 'invalid_date';
  return value > today ? 'future_date' : null;
}

function checkWeight(value) {
  return Number.isInteger(value) && value >= 1 && value <= 3 ? null : 'invalid_weight';
}

/**
 * Why a quiz may not be published; an empty list means it may.
 * @param {{questionIds: number[], partyIds: number[], stances: {questionId: number, partyId: number}[]}} quiz
 *   stances of parties outside partyIds do not count
 * @returns {{code: string, questionId?: number, partyId?: number}[]}
 */
function publishProblems({ questionIds, partyIds, stances }) {
  const problems = [];
  if (questionIds.length < MIN_QUESTIONS) problems.push({ code: 'too_few_questions' });
  if (partyIds.length < MIN_PARTIES) problems.push({ code: 'too_few_parties' });
  const inQuiz = new Set(partyIds);
  const counted = stances.filter((stance) => inQuiz.has(stance.partyId));
  const questions = new Set(counted.map((stance) => stance.questionId));
  const parties = new Set(counted.map((stance) => stance.partyId));
  for (const questionId of questionIds) {
    if (!questions.has(questionId)) problems.push({ code: 'question_without_stance', questionId });
  }
  for (const partyId of partyIds) {
    if (!parties.has(partyId)) problems.push({ code: 'party_without_stance', partyId });
  }
  return problems;
}

module.exports = {
  MIN_QUESTIONS,
  MIN_PARTIES,
  MAX_QUESTIONS,
  LIMITS,
  isText,
  textLength,
  checkText,
  checkUrl,
  checkDate,
  checkWeight,
  publishProblems,
};
