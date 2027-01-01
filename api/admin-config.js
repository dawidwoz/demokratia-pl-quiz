'use strict';

// Every admin-panel tunable in one place (change admin-quiz-management, S-05). Rules about the quiz itself
// live in quiz-rules.js. No secrets live in this file.

const HOUR_MS = 60 * 60 * 1000;

module.exports = {
  // A whole quiz travels in one request: 100 questions at the field limits stay below this.
  MAX_BODY_BYTES: 512 * 1024,

  // "Today" for source dates: an admin in Poland may enter today's date right after midnight.
  TIME_ZONE: 'Europe/Warsaw',

  // In-memory limiter budgets (counters are lost on restart, as for the auth limits).
  LIMITS: {
    writesPerUser: { max: 120, windowMs: HOUR_MS },
  },
};
