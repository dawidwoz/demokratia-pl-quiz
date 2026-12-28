'use strict';

// Saved-results logic (change save-quiz-result, S-04): save, list, get and delete a logged-in user's
// results. No HTTP here (see results-routes.js) and no SQL (see results-store.js): the store and the
// quiz data are injected, so tests drive every branch with fakes. Every method takes (user, input),
// where `user` is the logged-in caller ({ id, email }), and returns { status, body }.
//
// Privacy rules, enforced here:
//  - a save needs explicit consent (`consent: true`) given under the current policy version
//    (`consentVersion`), which is recorded per row;
//  - the result is recomputed on the server from the answers in the save request; the answers are
//    used for that and dropped, never stored, returned or logged; only party percents are saved;
//  - a result someone else owns is reported exactly like a missing one (404);
//  - nothing here logs an email, an answer or a body (only short error codes).

const defaultConfig = require('./results-config');
const authConfig = require('./auth-config');
const { createLimiter } = require('./rate-limit');
const { computeResult, formatParties } = require('./scoring');
const { parseAnswers, InvalidRequestError } = require('./validate');

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorCode(error) {
  return typeof error?.code === 'string' ? error.code : 'UNKNOWN';
}

const reply = (status, body) => ({ status, body });
const failure = (status, code, extra) => reply(status, { status: 'error', code, ...extra });
const notFound = () => reply(404, { status: 'not_found' });
const invalidRequest = () => failure(400, 'invalid_request');

function createResultsService({
  store,
  data,
  config = defaultConfig,
  consentVersion = authConfig.TERMS_VERSION,
  now = Date.now,
}) {
  const savesPerUser = createLimiter({ ...config.LIMITS.savesPerUser, now });

  let lastPurge = 0;
  // Housekeeping at most once per PURGE_INTERVAL_MS, never awaited. Triggered by results requests and,
  // through the auth service's own housekeeping (see app.js), by registrations and logins.
  // Reads filter by age themselves, so an expired result is hidden even before this runs.
  function maybePurge() {
    if (now() - lastPurge < config.PURGE_INTERVAL_MS) return;
    lastPurge = now();
    store.purgeExpired().catch((error) => {
      console.error(`results housekeeping failed: ${errorCode(error)}`);
    });
  }

  async function save(user, body) {
    maybePurge();
    if (!isObject(body)) return invalidRequest();
    if (body.consent !== true) return failure(422, 'consent_required');
    // The consent must be for the text in force: a page left open across a deploy shows an older one.
    if (body.consentVersion !== consentVersion) return failure(409, 'consent_outdated');
    if (!Number.isInteger(body.quizId) || body.quizId < 1) return invalidRequest();
    if (!savesPerUser.hit(String(user.id))) return failure(429, 'rate_limited');

    const scoring = await data.getScoringData(body.quizId);
    if (!scoring) return notFound();

    let answers;
    try {
      answers = parseAnswers(
        body,
        scoring.questions.map((question) => question.id),
      );
    } catch (error) {
      if (error instanceof InvalidRequestError) return invalidRequest();
      throw error;
    }

    let result;
    try {
      result = computeResult({ questions: scoring.questions, parties: scoring.parties, answers });
    } catch (error) {
      // Invalid quiz data in the database (for example an out-of-range weight): not the caller's fault.
      if (error instanceof RangeError) {
        throw Object.assign(new Error('invalid quiz data'), { code: 'INVALID_QUIZ_DATA' });
      }
      throw error;
    }
    if (result.status === 'insufficient_answers') {
      return failure(422, 'insufficient_answers', {
        answered: result.answered,
        total: result.total,
        minAnswered: Math.ceil(result.total / 2),
      });
    }

    const names = new Map(scoring.parties.map((party) => [party.id, party.name]));
    const saved = await store.saveResult({
      userId: user.id,
      quizId: body.quizId,
      quizTitle: scoring.title,
      answered: result.answered,
      total: result.total,
      parties: formatParties(result.parties, names),
      consentVersion,
    });
    return reply(201, { result: saved });
  }

  async function list(user) {
    maybePurge();
    return reply(200, { results: await store.listResults(user.id) });
  }

  async function get(user, id) {
    maybePurge();
    const result = await store.getResult(user.id, id);
    return result ? reply(200, { result }) : notFound();
  }

  async function remove(user, id) {
    maybePurge();
    return (await store.deleteResult(user.id, id)) ? reply(200, { status: 'ok' }) : notFound();
  }

  return { save, list, get, remove, housekeep: maybePurge };
}

module.exports = { createResultsService };
