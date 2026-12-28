<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Save quiz result (S-04)

- **Plan**: context/changes/save-quiz-result/plan.md
- **Scope**: Full plan (`24403a5..2a8e4bc`)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-28
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 5 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Evidence

- Rerun on 2026-12-28, all passing: `npm test` (125 app, 246 API, 22 opt-in DB tests skipped), the store, service, routes, handler and legal-config test files, `npm run build`, Prettier (ignoring line endings), and the go-live guard (passes now, exits 1 with `LEGAL_REVIEWED = false`).
- The real-database test and `SHOW CREATE TABLE` were run by the owner in Phase 1; not rerun here. The manual steps rest on the owner's confirmation.
- No planned item is missing and every "What We're NOT Doing" line is respected. Server-side access control was found sound: owner filter on every query, same-origin check, session check before the body, no answers stored or logged.

## Triage (2026-12-28)

Fixed: F1, F2 (Fix B), F3, F4, F5, F6 (Fix A), F7, F9. Skipped: F8, F10. After the fixes: 135 app and 252 API tests pass, the owner reran the opt-in DB test (6 of 6), and undoing the main fixes made their tests fail. The verdict above describes the code before triage.

## Findings

### F1 — The saved result can differ from the result shown

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/quiz-run/quiz-run.ts:170-195,232
- **Detail**: While "Pokaż wynik" waits for the server, the answer, "Pomiń" and "Wstecz" buttons still work. If the user changes an answer in that moment, the result shown belongs to the old answers, but `save()` sends the current ones, so the server stores percentages the user never saw or consented to. "Twoja odpowiedź" in the details is wrong too. Reproduced with a temporary spec.
- **Fix**: Ignore `choose`, `skip` and `back` while `submitting()`, disable those buttons, and add the reproduction as a spec.
- **Decision**: FIXED — answer, skip and back do nothing (and are disabled) while the result is computed; spec added

### F2 — Result pages ignore account changes, and a refused delete looks successful

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Safety & Quality
- **Location**: src/app/my-results/my-results.ts:80; src/app/my-results/saved-result.ts:102; src/app/quiz-run/quiz-run.ts:225; src/app/app.ts:20
- **Detail**: The result pages never look at `AuthState`. (a) If another account logs in in a second tab, deleting a result in the first tab gets 404 ("not yours"), which the page treats as deleted: the user believes consent is withdrawn while the row stays. (b) Saving in the first tab stores the result in the other account. (c) If logout fails (offline), the header shows logged-out links while the results stay on screen. (d) A 401 on these pages does not update the header. From reading the code; not reproduced in a browser. Needs two accounts in one browser or a failed logout.
- **Fix A ⭐ Recommended**: Fix it in the app: clear and reload the result pages when the signed-in user changes, on 404 after delete reload the list instead of removing the row, and call `auth.refresh()` on 401 and when the tab becomes visible again.
  - Strength: No API change; covers (a), (c) and (d), and most of (b), because returning to the tab refreshes who is signed in.
  - Tradeoff: One extra `/api/auth/me` request when a tab regains focus.
  - Confidence: MED — the pattern exists in `QuizRun`, but the focus refresh is new here.
  - Blind spot: A click made before the refresh answers can still save to the other account.
- **Fix B**: Fix A, plus the app sends the user id it shows with every save and delete, and the API refuses a mismatch with 409.
  - Strength: Closes (b) completely, on the server.
  - Tradeoff: Changes the API contract, its tests and README for a rare case.
  - Confidence: HIGH — a plain comparison with `currentUser(req)`.
  - Blind spot: None significant.
- **Decision**: FIXED via Fix B — the app follows the signed-in user (tab focus, 401, logout); POST and DELETE carry `X-Quiz-User` and the API answers 409 `account_changed` on a mismatch

### F3 — A stored save can be reported as failed

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: api/results-service.js:94-104
- **Detail**: `saveResult()` commits, then a separate `getResult()` reads the row for the response. If that read fails, the user gets 503 although the result is stored; a retry makes a duplicate and, at the cap, deletes one more old result. Reproduced with the fake store. The plan did not call for the second read. No test covers it.
- **Fix**: Read the row back inside the same transaction, so a failed read rolls the save back, and return it from `saveResult()`.
- **Decision**: FIXED — the row is read back inside the save transaction; an unreadable row rolls it back

### F4 — The save time is wrong if Node and the database use different time zones

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: api/results-store.js:15,41
- **Detail**: mysql2 reads `created_at` in Node's own time zone, and `db.js` sets none. If the host runs the database in Polish time and Node in UTC, the page shows the save 1–2 hours late. The host's zones are unknown. Retention is not affected (it runs in SQL). The DB test only checks that the date is valid (`results-store.db.test.js:92`).
- **Fix**: Select `UNIX_TIMESTAMP(created_at)` and build the date from it; make the DB test compare with the current time.
- **Decision**: FIXED — `UNIX_TIMESTAMP(created_at)`; the opt-in DB test now checks the time

### F5 — The test guarding the anonymous quiz routes cannot fail

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: api/test/results-routes.test.js:371; api/test/auth-routes.test.js:392
- **Detail**: The plan requires proof that the anonymous quiz routes do no session lookup. The test sends no cookie, so a lookup would return early and leave no trace. Proven: with a session lookup added to the result route, all 38 tests stayed green. The code itself is correct.
- **Fix**: Send a valid session cookie to all three quiz routes in both tests and keep the empty-log assertions.
- **Decision**: FIXED — both tests send a live session cookie to all three quiz routes; they fail when a lookup is added

### F6 — Expired results are deleted only when someone uses saved results

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: api/results-service.js:46
- **Detail**: Results vanish from view at 365 days, but the rows are deleted only on the next saved-results request. With no such traffic they stay indefinitely. The policy says so honestly but gives no upper limit, which is weak for special-category data.
- **Fix A ⭐ Recommended**: Also run the purge from the existing hourly housekeeping on register and login.
  - Strength: Small; uses the existing pattern in `auth-service.js`.
  - Tradeoff: Still depends on some traffic, so there is no hard deadline.
  - Confidence: HIGH — same hook as the session cleanup.
  - Blind spot: How often people register or log in on the live site.
- **Fix B**: A daily cron job on the host that runs a purge script.
  - Strength: A real upper limit (365 days plus one).
  - Tradeoff: Manual cPanel setup that someone must keep working.
  - Confidence: MED — cron on this hosting plan was not checked.
  - Blind spot: Whether cron jobs get the app's environment variables.
- **Decision**: FIXED via Fix A — registrations and logins also trigger the purge (at most hourly); there is still no hard deadline without traffic

### F7 — The recorded consent version is the server's, not the one the user saw

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: api/results-service.js:38,101; src/app/results-api.ts
- **Detail**: A tab left open across a deploy shows the old policy version, but the row records the new one, so the consent record would be wrong. Nothing in the request says which version the user saw.
- **Fix**: Send the app's `TERMS_VERSION` with the save and refuse a mismatch with a "reload the page" message.
  - Strength: The stored version is always the one shown.
  - Tradeoff: One more field, error code and message.
  - Confidence: HIGH — both sides already have the constant.
  - Blind spot: None significant.
- **Decision**: FIXED — the save carries `consentVersion`; a mismatch is 409 `consent_outdated`

### F8 — Nothing ties the "10" and "365 days" in the app and legal texts to the API

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: api/results-config.js; src/app/quiz.models.ts:108; src/app/legal/
- **Detail**: Changing `RETENTION_DAYS` or `MAX_PER_QUIZ` in the API would leave the policy, terms and warning false with every test green.
- **Fix**: Extend `api/test/legal-config.test.js`, which already does this for `TERMS_VERSION`, to compare these values too.
- **Decision**: SKIPPED

### F9 — Two misleading states in the interface

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/my-results/my-results.html:60; src/app/my-results/saved-result.html:82; src/app/quiz-run/quiz-run.ts:262
- **Detail**: "Anuluj" stays clickable while a delete is already running, but does not stop it. And when the session expired during the quiz, the count request already gets 401, yet the page still invites the user to consent and save, which then fails.
- **Fix**: Disable "Anuluj" and the other delete buttons while deleting; on 401 from the count request call `auth.refresh()`.
- **Decision**: FIXED — "Anuluj" and other delete buttons are disabled while deleting; a 401 from the count request shows the expired session at once

### F10 — Smaller test gaps and stale wording

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: api/test/results-routes.test.js:319-367; src/app/quiz-run/quiz-run.spec.ts; CLAUDE.md:7
- **Detail**: `no-store` and "nothing is logged" are not asserted for every status code; the 503 for a failing session lookup is untested; only one of the eight new save-panel tests checks browser storage. `CLAUDE.md` still calls the legal pages "draft".
- **Fix**: Add the missing assertions, check storage in `afterEach`, and drop "draft" from `CLAUDE.md`.
- **Decision**: SKIPPED
