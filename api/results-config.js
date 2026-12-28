'use strict';

// Every saved-results tunable in one place (change save-quiz-result, S-04). Change them here, not at
// call sites. No secrets live in this file.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

module.exports = {
  // A saved result is visible for this many days after it was saved, then purged (privacy policy).
  RETENTION_DAYS: 365,

  // Each user keeps at most this many saved results per quiz; saving one more deletes the oldest.
  MAX_PER_QUIZ: 10,

  // In-memory limiter budgets (counters are lost on restart, as for the auth limits).
  LIMITS: {
    savesPerUser: { max: 30, windowMs: HOUR_MS },
  },

  // Expired results are deleted at most this often, triggered by results requests, never awaited.
  PURGE_INTERVAL_MS: HOUR_MS,
};
