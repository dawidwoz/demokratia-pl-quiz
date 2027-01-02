'use strict';

// HTTP layer for /api/admin/* (changes admin-quiz-management, S-05, and admin-party-positions, S-06):
// quizzes, party stances and parties, for admins.
//   GET  /api/admin/quizzes                  all quizzes, drafts included
//   POST /api/admin/quizzes                  create a draft
//   GET  /api/admin/quizzes/:id              one quiz as the panel edits it
//   POST /api/admin/quizzes/:id              save the whole quiz
//   POST /api/admin/quizzes/:id/publish      (and /unpublish)
//   GET  /api/admin/quizzes/:id/positions    every stance of the quiz's parties
//   POST /api/admin/quizzes/:id/questions/:questionId/positions   save the stances of one question
//   GET  /api/admin/parties                  the parties a quiz can use
//   POST /api/admin/parties                  add a party
//   POST /api/admin/parties/:id              rename a party
// The logic lives in admin-service.js. Checks run before the body is read, in this order: route,
// same-origin (POST, see auth-routes.js for the CSRF rules), logged in, admin role, same user (POST, see
// results-routes.js). Every response is `Cache-Control: no-store`. Errors log a short code only.

const { sendJson, readJsonBody, PayloadTooLargeError } = require('./http');
const { InvalidRequestError } = require('./validate');
const { isSameOriginRequest } = require('./auth-routes');
const { MAX_BODY_BYTES } = require('./admin-config');

const ROUTES = [
  { path: /^\/api\/admin\/quizzes$/, GET: 'listQuizzes', POST: 'createQuiz' },
  { path: /^\/api\/admin\/quizzes\/([1-9]\d{0,8})$/, GET: 'getQuiz', POST: 'saveQuiz' },
  { path: /^\/api\/admin\/quizzes\/([1-9]\d{0,8})\/publish$/, POST: 'publish' },
  { path: /^\/api\/admin\/quizzes\/([1-9]\d{0,8})\/unpublish$/, POST: 'unpublish' },
  { path: /^\/api\/admin\/quizzes\/([1-9]\d{0,8})\/positions$/, GET: 'getPositions' },
  {
    path: /^\/api\/admin\/quizzes\/([1-9]\d{0,8})\/questions\/([1-9]\d{0,8})\/positions$/,
    POST: 'savePositions',
  },
  { path: /^\/api\/admin\/parties$/, GET: 'listParties', POST: 'createParty' },
  { path: /^\/api\/admin\/parties\/([1-9]\d{0,8})$/, POST: 'renameParty' },
];
const METHODS = ['GET', 'POST'];

const USER_HEADER = 'x-quiz-user';

function findRoute(method, pathname) {
  if (!METHODS.includes(method)) return null;
  for (const route of ROUTES) {
    const match = route.path.exec(pathname);
    if (match && route[method]) {
      const [id, questionId] = [match[1], match[2]].map((value) => (value ? Number(value) : null));
      return { action: route[method], id, questionId };
    }
  }
  return null;
}

function errorCode(error) {
  return typeof error?.code === 'string' ? error.code : 'UNKNOWN';
}

function unavailable(res, error) {
  console.error(`admin request failed: ${errorCode(error)}`);
  return sendJson(res, 503, { status: 'error', code: 'unavailable' });
}

// service: see admin-service.js. currentUser(req) -> { id, email, role } | null (auth-routes.js).
function createAdminRoutes({ service, currentUser }) {
  async function handle(req, res, pathname) {
    res.setHeader('Cache-Control', 'no-store');
    const hasBody = req.method === 'POST';
    // Ends a request whose body will not be read, so the socket is not kept open for it.
    const refuse = (status, code) => {
      if (hasBody) res.setHeader('Connection', 'close');
      req.resume();
      return sendJson(res, status, { status: 'error', code });
    };

    const route = findRoute(req.method, pathname);
    if (!route) return sendJson(res, 404, { status: 'not_found' });
    if (hasBody && !isSameOriginRequest(req)) return refuse(403, 'csrf_rejected');

    let user;
    try {
      user = await currentUser(req);
    } catch (error) {
      console.error(`admin request failed: ${errorCode(error)}`);
      return refuse(503, 'unavailable');
    }
    if (!user) return refuse(401, 'unauthenticated');
    if (user.role !== 'admin') return refuse(403, 'forbidden');
    if (hasBody && req.headers[USER_HEADER] !== String(user.id)) {
      return refuse(409, 'account_changed');
    }

    let body = null;
    if (hasBody) {
      try {
        body = await readJsonBody(req, MAX_BODY_BYTES);
      } catch (error) {
        if (error instanceof PayloadTooLargeError) return refuse(413, 'payload_too_large');
        if (error instanceof InvalidRequestError) {
          return sendJson(res, 400, { status: 'error', code: 'invalid_request' });
        }
        throw error;
      }
    } else {
      req.resume(); // GET bodies are ignored
    }

    let result;
    try {
      result = await service[route.action]({
        user,
        id: route.id,
        questionId: route.questionId,
        body,
      });
    } catch (error) {
      return unavailable(res, error);
    }
    return sendJson(res, result.status, result.body);
  }

  return { handle };
}

module.exports = { createAdminRoutes };
