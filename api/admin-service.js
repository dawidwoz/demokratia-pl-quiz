'use strict';

// Admin-panel logic (changes admin-quiz-management, S-05, and admin-party-positions, S-06): list, read,
// create, save, publish and unpublish quizzes; read and save party stances; add and rename parties. No HTTP
// here (see admin-routes.js, which also checks the role) and no SQL (see admin-quiz-store.js). Every method
// takes ({ user, id, questionId, body }) and returns { status, body }.
//
// A body of the wrong shape is 400 invalid_request (a broken client). A well-formed body with values the
// admin can correct is 422 invalid_quiz with `errors: [{ path, reason }]`, e.g. questions.3.source.label or
// positions.2.justification (an index into the positions that were sent). A party name is 422 invalid_party.
//
// The admin enters the finished stance. Nothing here checks it against the club-majority rule
// (content.js, deriveStance): that is the owner's decision of 2027-01-02.

const defaultConfig = require('./admin-config');
const { createLimiter } = require('./rate-limit');
const { STANCES } = require('./scoring');
const {
  LIMITS,
  MAX_QUESTIONS,
  textLength,
  checkText,
  checkUrl,
  checkDate,
  checkWeight,
} = require('./quiz-rules');

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => Number.isInteger(value) && value > 0;
const isIdList = (value) =>
  Array.isArray(value) && value.every(isId) && new Set(value).size === value.length;
const isStringOrNull = (value) => value === null || typeof value === 'string';
const isSource = (value) =>
  isObject(value) &&
  typeof value.label === 'string' &&
  isStringOrNull(value.url) &&
  isStringOrNull(value.date);

const reply = (status, body) => ({ status, body });
const failure = (status, code, extra) => reply(status, { status: 'error', code, ...extra });
const notFound = () => reply(404, { status: 'not_found' });
const invalidRequest = () => failure(400, 'invalid_request');

function hasQuizShape(body) {
  return (
    isObject(body) &&
    typeof body.title === 'string' &&
    isStringOrNull(body.description) &&
    isIdList(body.partyIds) &&
    Array.isArray(body.questions) &&
    body.questions.every(
      (question) =>
        isObject(question) &&
        (question.id === null || isId(question.id)) &&
        typeof question.text === 'string' &&
        isSource(question.source),
    )
  );
}

function hasPositionsShape(body) {
  return (
    isObject(body) &&
    isId(body.version) &&
    isIdList(body.removedPartyIds) &&
    Array.isArray(body.positions) &&
    body.positions.every(
      (position) =>
        isObject(position) &&
        STANCES.includes(position.stance) &&
        typeof position.justification === 'string' &&
        isSource(position.source),
    ) &&
    isIdList(body.positions.map((position) => position.partyId))
  );
}

const normalizeSource = ({ label, url, date }) => ({
  label: label.trim(),
  url: url?.trim() || null,
  date: date?.trim() || null,
});

// Trims every text; an empty description or URL is stored as NULL.
function normalizeQuiz(body) {
  return {
    title: body.title.trim(),
    description: body.description?.trim() || null,
    partyIds: body.partyIds,
    questions: body.questions.map(({ id, text, weight, source }) => ({
      id,
      text: text.trim(),
      weight,
      source: normalizeSource(source),
    })),
  };
}

const normalizePositions = (positions) =>
  positions.map(({ partyId, stance, justification, source }) => ({
    partyId,
    stance,
    justification: justification.trim(),
    source: normalizeSource(source),
  }));

// Collects { path, reason } for every check that returns a reason.
function errorList(today) {
  const errors = [];
  const check = (path, reason) => reason && errors.push({ path, reason });
  const checkSource = (path, source) => {
    check(`${path}.label`, checkText(source.label, LIMITS.sourceLabel));
    check(`${path}.url`, checkUrl(source.url));
    check(`${path}.date`, checkDate(source.date, today));
  };
  return { errors, check, checkSource };
}

function findErrors(quiz, today) {
  const { errors, check, checkSource } = errorList(today);
  check('title', checkText(quiz.title, LIMITS.title));
  if (quiz.description !== null && textLength(quiz.description) > LIMITS.description) {
    check('description', 'too_long');
  }
  if (quiz.questions.length > MAX_QUESTIONS) check('questions', 'too_many');
  quiz.questions.forEach(({ text, weight, source }, index) => {
    const path = `questions.${index}`;
    check(`${path}.text`, checkText(text, LIMITS.text));
    check(`${path}.weight`, checkWeight(weight));
    checkSource(`${path}.source`, source);
  });
  return errors;
}

function findPositionErrors(positions, today) {
  const { errors, check, checkSource } = errorList(today);
  positions.forEach(({ justification, source }, index) => {
    const path = `positions.${index}`;
    check(`${path}.justification`, checkText(justification, LIMITS.justification));
    checkSource(`${path}.source`, source);
  });
  return errors;
}

const invalidName = (reason) =>
  failure(422, 'invalid_party', { errors: [{ path: 'name', reason }] });

function createAdminService({ store, config = defaultConfig, now = Date.now }) {
  const writesPerUser = createLimiter({ ...config.LIMITS.writesPerUser, now });
  const today = () =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: config.TIME_ZONE }).format(new Date(now()));

  // The answer of the store as a response.
  function respond({ status, ...result }, success = 200) {
    switch (status) {
      case 'ok':
        return reply(success, result);
      case 'not_found':
        return notFound();
      case 'quiz_changed':
        return failure(409, 'quiz_changed');
      case 'quiz_published':
        return failure(422, 'quiz_published');
      case 'not_publishable':
        return failure(422, 'not_publishable', { problems: result.problems });
      case 'last_stance':
        return failure(422, 'last_stance', { problems: result.problems });
      case 'duplicate':
        return invalidName('duplicate');
      case 'invalid_request':
        return invalidRequest();
      default:
        throw Object.assign(new Error('unknown store result'), { code: 'UNKNOWN_STORE_RESULT' });
    }
  }

  const mayWrite = (user) => writesPerUser.hit(String(user.id));

  async function listQuizzes() {
    return reply(200, { quizzes: await store.listQuizzes() });
  }

  async function listParties() {
    return reply(200, { parties: await store.listParties() });
  }

  async function getQuiz({ id }) {
    const quiz = await store.getQuiz(id);
    return quiz ? reply(200, { quiz }) : notFound();
  }

  async function createQuiz({ user, body }) {
    if (!hasQuizShape(body)) return invalidRequest();
    const quiz = normalizeQuiz(body);
    const errors = findErrors(quiz, today());
    if (errors.length > 0) return failure(422, 'invalid_quiz', { errors });
    if (!mayWrite(user)) return failure(429, 'rate_limited');
    return respond(await store.createQuiz(quiz), 201);
  }

  async function saveQuiz({ user, id, body }) {
    if (!hasQuizShape(body) || !isId(body.version) || !isIdList(body.removedQuestionIds)) {
      return invalidRequest();
    }
    const quiz = normalizeQuiz(body);
    const errors = findErrors(quiz, today());
    if (errors.length > 0) return failure(422, 'invalid_quiz', { errors });
    if (!mayWrite(user)) return failure(429, 'rate_limited');
    const { version, removedQuestionIds } = body;
    return respond(await store.saveQuiz(id, { ...quiz, version, removedQuestionIds }));
  }

  async function setPublished({ user, id, body }, published) {
    if (!isObject(body) || !isId(body.version)) return invalidRequest();
    if (!mayWrite(user)) return failure(429, 'rate_limited');
    return respond(await store.setPublished(id, { version: body.version, published }));
  }

  async function getPositions({ id }) {
    const positions = await store.getPositions(id);
    return positions ? reply(200, positions) : notFound();
  }

  async function savePositions({ user, id, questionId, body }) {
    if (!hasPositionsShape(body)) return invalidRequest();
    const positions = normalizePositions(body.positions);
    const errors = findPositionErrors(positions, today());
    if (errors.length > 0) return failure(422, 'invalid_quiz', { errors });
    if (!mayWrite(user)) return failure(429, 'rate_limited');
    const { version, removedPartyIds } = body;
    return respond(
      await store.savePositions(id, questionId, { version, positions, removedPartyIds }),
    );
  }

  // save(name) -> the store's answer
  async function saveParty({ user, body }, save, success) {
    if (!isObject(body) || typeof body.name !== 'string') return invalidRequest();
    const name = body.name.trim();
    const reason = checkText(name, LIMITS.partyName);
    if (reason) return invalidName(reason);
    if (!mayWrite(user)) return failure(429, 'rate_limited');
    return respond(await save(name), success);
  }

  return {
    listQuizzes,
    listParties,
    getQuiz,
    createQuiz,
    saveQuiz,
    getPositions,
    savePositions,
    createParty: (input) => saveParty(input, (name) => store.createParty(name), 201),
    renameParty: (input) => saveParty(input, (name) => store.renameParty(input.id, name)),
    publish: (input) => setPublished(input, true),
    unpublish: (input) => setPublished(input, false),
  };
}

module.exports = { createAdminService };
