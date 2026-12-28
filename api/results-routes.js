'use strict';

// HTTP layer for /api/results* (change save-quiz-result, S-04): a logged-in user's saved results.
//   POST   /api/results       save (body: { quizId, answers, consent: true })
//   GET    /api/results       list the caller's results, newest first
//   GET    /api/results/:id   one of the caller's results
//   DELETE /api/results/:id   delete one of the caller's results
// The logic lives in results-service.js; the caller is found with the auth module's currentUser(req),
// so the session rules are the same as for /api/auth/me. Every response is `Cache-Control: no-store`.
// Checks run before the body is read, in this order: route, same-origin (POST/DELETE, see
// auth-routes.js for the CSRF rules), logged in, same user (POST/DELETE). Nothing here logs a body, an answer, an email or a
// cookie; errors log a short code only.

const { sendJson, readJsonBody, PayloadTooLargeError } = require('./http');
const { InvalidRequestError } = require('./validate');
const { isSameOriginRequest } = require('./auth-routes');

const PATH = /^\/api\/results(?:\/([1-9]\d{0,8}))?$/;
const COLLECTION = { GET: 'list', POST: 'save' };
const ITEM = { GET: 'get', DELETE: 'remove' };

// POST and DELETE name the user the page is showing. Tabs share one session cookie, so after someone else
// logs in in another tab an old page would otherwise save into, or fail to delete from, the wrong account.
const USER_HEADER = 'x-quiz-user';

function errorCode(error) {
  return typeof error?.code === 'string' ? error.code : 'UNKNOWN';
}

// Ends a request whose body will not be read, so the socket is not kept open for it.
function dropBody(req, res) {
  res.setHeader('Connection', 'close');
  req.resume();
}

function unavailable(res, error) {
  console.error(`results request failed: ${errorCode(error)}`);
  return sendJson(res, 503, { status: 'error', code: 'unavailable' });
}

// service: see results-service.js. currentUser(req) -> { id, email } | null (auth-routes.js).
function createResultsRoutes({ service, currentUser }) {
  async function handle(req, res, pathname) {
    res.setHeader('Cache-Control', 'no-store');
    const match = PATH.exec(pathname);
    const id = match && match[1] ? Number(match[1]) : null;
    const name = match ? (id === null ? COLLECTION : ITEM)[req.method] : undefined;
    if (!name) return sendJson(res, 404, { status: 'not_found' });

    const hasBody = req.method === 'POST';
    const changesState = req.method === 'POST' || req.method === 'DELETE';
    if (changesState && !isSameOriginRequest(req)) {
      dropBody(req, res);
      return sendJson(res, 403, { status: 'error', code: 'csrf_rejected' });
    }

    let user;
    try {
      user = await currentUser(req);
    } catch (error) {
      if (hasBody) dropBody(req, res);
      return unavailable(res, error);
    }
    if (!user) {
      if (hasBody) dropBody(req, res);
      return sendJson(res, 401, { status: 'error', code: 'unauthenticated' });
    }
    if (changesState && req.headers[USER_HEADER] !== String(user.id)) {
      if (hasBody) dropBody(req, res);
      return sendJson(res, 409, { status: 'error', code: 'account_changed' });
    }

    let body = null;
    if (hasBody) {
      try {
        body = await readJsonBody(req);
      } catch (error) {
        if (error instanceof PayloadTooLargeError) {
          res.setHeader('Connection', 'close');
          return sendJson(res, 413, { status: 'error', code: 'payload_too_large' });
        }
        if (error instanceof InvalidRequestError) {
          return sendJson(res, 400, { status: 'error', code: 'invalid_request' });
        }
        throw error;
      }
    } else {
      req.resume(); // GET/DELETE bodies are ignored
    }

    let result;
    try {
      result = await (id === null ? service[name](user, body) : service[name](user, id));
    } catch (error) {
      return unavailable(res, error);
    }
    return sendJson(res, result.status, result.body);
  }

  return { handle };
}

module.exports = { createResultsRoutes };
