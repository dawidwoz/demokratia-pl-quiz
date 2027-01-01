'use strict';

// Admin-panel logic (change admin-quiz-management, S-05): list, read, create, save, publish and unpublish
// quizzes. No HTTP here (see admin-routes.js, which also checks the role) and no SQL (see
// admin-quiz-store.js). Every method takes ({ user, id, body }) and returns { status, body }.
//
// A body of the wrong shape is 400 invalid_request (a broken client). A well-formed body with values the
// admin can correct is 422 invalid_quiz with `errors: [{ path, reason }]`, e.g. questions.3.source.label.

const defaultConfig = require('./admin-config');
const { createLimiter } = require('./rate-limit');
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
        isObject(question.source) &&
        typeof question.source.label === 'string' &&
        isStringOrNull(question.source.url) &&
        isStringOrNull(question.source.date),
    )
  );
}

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
      source: {
        label: source.label.trim(),
        url: source.url?.trim() || null,
        date: source.date?.trim() || null,
      },
    })),
  };
}

function findErrors(quiz, today) {
  const errors = [];
  const check = (path, reason) => reason && errors.push({ path, reason });
  check('title', checkText(quiz.title, LIMITS.title));
  if (quiz.description !== null && textLength(quiz.description) > LIMITS.description) {
    check('description', 'too_long');
  }
  if (quiz.questions.length > MAX_QUESTIONS) check('questions', 'too_many');
  quiz.questions.forEach(({ text, weight, source }, index) => {
    const path = `questions.${index}`;
    check(`${path}.text`, checkText(text, LIMITS.text));
    check(`${path}.weight`, checkWeight(weight));
    check(`${path}.source.label`, checkText(source.label, LIMITS.sourceLabel));
    check(`${path}.source.url`, checkUrl(source.url));
    check(`${path}.source.date`, checkDate(source.date, today));
  });
  return errors;
}

function createAdminService({ store, config = defaultConfig, now = Date.now }) {
  const writesPerUser = createLimiter({ ...config.LIMITS.writesPerUser, now });
  const today = () =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: config.TIME_ZONE }).format(new Date(now()));

  // The answer of the store as a response.
  function respond(result, success = 200) {
    switch (result.status) {
      case 'ok':
        return reply(success, { quiz: result.quiz });
      case 'not_found':
        return notFound();
      case 'quiz_changed':
        return failure(409, 'quiz_changed');
      case 'quiz_published':
        return failure(422, 'quiz_published');
      case 'not_publishable':
        return failure(422, 'not_publishable', { problems: result.problems });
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

  return {
    listQuizzes,
    listParties,
    getQuiz,
    createQuiz,
    saveQuiz,
    publish: (input) => setPublished(input, true),
    unpublish: (input) => setPublished(input, false),
  };
}

module.exports = { createAdminService };
