# Save quiz result (S-04) Implementation Plan

## Overview

A logged-in user can save their quiz result after ticking an explicit consent box, see their saved results again in "Moje wyniki", open one, and delete it. Only the owner can see a saved result. The server recomputes the result from the answers sent with the save request and stores only the party percentages and the quiz they belong to. Answers are never stored. The privacy policy and terms move to version 2, because a saved result is treated as data revealing political opinions (RODO Art. 9). Roadmap S-04, PRD FR-005.

## Current State Analysis

- **Results are computed but never stored.** The anonymous result endpoint `POST /api/quizzes/:id/result` is stateless (`api/handler.js:74-143`, `api/quiz-data.js:5`). No table, route or UI for saved results exists. The last migration is `0011_create_email_tokens.sql`.
- **Sessions are only resolved inside the auth module.**
  - `readSessionToken` is a closure in `createAuthRoutes` (`api/auth-routes.js:71-82`).
  - `service.me()` is the only path from a session token to a user (`api/auth-service.js:221-233`).
  - The same-origin (CSRF) check is exported but used only for `/api/auth/*` POSTs (`api/auth-routes.js:44-54,95-99`).
  - The quiz routes must stay session-free; a test pins this (`api/test/auth-routes.test.js:392-399`).
- **On the front end, answers live only in `QuizRun` memory** (`src/app/quiz-run/quiz-run.ts:19-23,44`). A spec fails on any browser-storage write (`quiz-run.spec.ts:78-82`).
  - `AuthState` exposes `user`/`ready` signals (`src/app/auth/auth-state.ts`) and is injected only by `App` and the auth pages.
  - No 401 handling exists.
- **Legal texts list only account data.** The privacy policy covers email, password hash, verification, terms acceptance, sessions and email tokens (`src/app/legal/privacy-policy/privacy-policy.html:20-75`), with Art. 6 bases only.
  - `TERMS_VERSION = '1'` must stay equal in `src/app/legal/legal.config.ts:10` and `api/auth-config.js:31` (`api/test/legal-config.test.js`).
  - The version is written only at registration (`api/auth-service.js:116-120`) and never checked afterwards.

## Desired End State

- **Save:** a logged-in user who reaches a result sees a save panel.
  - The panel has an unticked consent checkbox and a "Zapisz wynik" button.
  - When they already have 10 saves of this quiz, a warning says the oldest will be deleted.
  - After saving, they see a confirmation with a link to the saved result.
- **Anonymous users:** an anonymous user sees a hint to log in before taking the quiz, with no save button.
- **Moje wyniki:** `/moje-wyniki` lists the user's saved results, newest first: quiz title, save date, the top-scoring party or parties, and "Usuń". `/moje-wyniki/:id` shows all parties with percent and "na podstawie k z M pytań" (or "brak danych") and allows deleting.
- **Server rules:**
  - Only the owner can read or delete a result; anyone else gets 404.
  - Results older than 365 days are never returned and are purged.
  - At most the 10 newest saves per user per quiz are kept.
  - Deleting the account (cascade) removes all of a user's results.
  - Answers are never stored or logged.
- **Legal texts:** the privacy policy and terms are version 2 and describe saved results, the Art. 9 consent, 365-day retention, and deletion. `LEGAL_REVIEWED` is `false` until the owner approves, so the deploy guard blocks production until then.

Verify with `npm test`, the opt-in DB test, and the manual steps in each phase.

### Key Discoveries:

- `getScoringData` → `parseAnswers` → `computeResult` → `formatParties` is the trusted computation path (`api/handler.js:43-57,74-143`). Reuse it; don't duplicate the formula.
- `getScoringData` reads only `SELECT id FROM quizzes` (`api/quiz-data.js:90`), so it has no quiz title for the snapshot yet.
- User-owned tables follow `sessions`/`email_tokens`: `user_id INT UNSIGNED` with `ON DELETE CASCADE` (`api/migrations/0010_create_sessions.sql`). The unverified-user purge (`api/auth-store.js:136-142`) therefore also removes results.
- Writes must use `db.write`/`db.transaction` (no retry), and the pool has only 3 connections (`api/db.js:11-17,87-128`).
- Housekeeping pattern: an hourly, never-awaited purge (`api/auth-service.js:66-74`).
- In-memory limiter: `createLimiter` (`api/rate-limit.js:8-55`). The 429 code is `rate_limited`.
- Test harness:
  - the API is driven as a real server on port 0 with fakes (`api/test/auth-routes.test.js:20-61`);
  - the store is tested by stubbing `db` (`api/test/auth-store.test.js:16-31`);
  - real-SQL tests are opt-in (`api/test/auth-store.db.test.js:1-30`).
- Front-end patterns: thin API services (`src/app/quiz-api.ts`), per-component error mapping (`src/app/auth/auth-messages.ts`), and `app.routes.spec.ts` requiring listed paths, `**` last, and titles ending in "Z kim mi po drodze".

## What We're NOT Doing

- Storing answers or per-question positions (FR-006 stays parked). Saved results have no "Dlaczego taki wynik" view.
- Keeping an anonymous result across login. There is no return URL and no hand-off of answers. The user must be logged in before taking the quiz.
- Forcing existing accounts (`terms_version = '1'`) to re-accept the terms. Per-save consent covers the new processing.
- Account deletion and data export (S-07), PNG export (S-08), comparison statistics (FR-007).
- A foreign key from saved results to `quizzes`/`parties`. Snapshots survive content deletion.
- Editing a saved result, sharing it, or showing it to anyone but the owner.
- DB-backed rate-limit counters. Limits are in memory and reset on restart, as for auth.

## Implementation Approach

The order is bottom-up: storage, then API, then UI, then legal texts and docs.

- **Separate results module.** It gets the current user through a small helper exposed by the auth routes, so the quiz routes stay untouched and session-free.
- **Server-side computation.** A save re-runs the existing scoring path and stores a snapshot: quiz id and title, answered/total, and each party's id, name, rounded percent and `counted`, in result order. The answers are discarded when the request ends.
- **Transactional save.** Insert and the 10-per-quiz trim run in one transaction, serialised per user.
- **Retention.** Reads filter out results older than 365 days, so visibility never depends on the purge having run.
- **Consent.** Recorded per row as the policy version current at save time.

## Critical Implementation Details

- **Cap under concurrency.**
  - The save transaction first locks the user's row (`SELECT id FROM users WHERE id = ? FOR UPDATE`), then inserts. It then deletes that user's rows for that quiz whose id is below the 10th-highest id, found with `ORDER BY id DESC LIMIT 1 OFFSET 9`.
  - "Latest" means highest auto-increment id. Timestamps have one-second resolution and can tie.
  - MySQL/MariaDB reject `LIMIT` inside an `IN (subquery)`, so read the boundary id first and delete with `id < ?`.
- **JSON as TEXT.** `parties_json` is plain `TEXT` written with `JSON.stringify` and parsed in the store. MariaDB's `JSON` type is a `LONGTEXT` alias that mysql2 returns as a string, while MySQL returns an object. TEXT behaves the same on both. The store validates the parsed shape and skips or rejects malformed rows, so one bad row never breaks the list. S-02 review F1 showed that a missing field crashed the view.
- **Answers never reach logs.** The save body carries answers like the anonymous endpoint, so every error path logs a short code only. Tests must spy on `console.*`, like `api/test/handler.test.js:273-315,407`.
- **Neutral "top party".** The list shows every party tied at the highest non-null percent, in the stored result order (percent desc, then Polish name order). If every percent is null it shows "brak danych". Showing only the first of a tie would favour one party alphabetically, against the PRD neutrality guardrail.

## Phase 1: Storage

### Overview

Add the `saved_results` table and a store module that saves with the cap, lists, gets, deletes, and purges by age. All of it is tested without a database, plus an opt-in real-SQL test.

### Changes Required:

#### 1. Migration

**File**: `api/migrations/0012_create_saved_results.sql`

**Intent**: Create the one user-owned table for saved results. It has exactly one DDL statement and is add-only, so it is backward-compatible with the running app.

**Contract**: `CREATE TABLE IF NOT EXISTS saved_results`. Conventions: InnoDB, `utf8mb4_unicode_ci`, named constraints. Columns:

- `id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY`
- `user_id INT UNSIGNED NOT NULL` with `CONSTRAINT fk_saved_results_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- `quiz_id INT UNSIGNED NOT NULL` (no FK, on purpose)
- `quiz_title VARCHAR(200) NOT NULL`
- `answered SMALLINT UNSIGNED NOT NULL`
- `total SMALLINT UNSIGNED NOT NULL`
- `parties_json TEXT NOT NULL`
- `consent_version VARCHAR(20) NOT NULL`
- `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`

Indexes: `idx_saved_results_user_quiz (user_id, quiz_id, id)` and `idx_saved_results_created (created_at)`. The consent time is `created_at`, because consent is given in the save request itself.

#### 2. Results config

**File**: `api/results-config.js` (new)

**Intent**: Keep the results tunables in one place, like `auth-config.js`.

**Contract**: exports `RETENTION_DAYS: 365`, `MAX_PER_QUIZ: 10`, `LIMITS.savesPerUser: { max: 30, windowMs: 1 h }`, and `PURGE_INTERVAL_MS: 1 h`.

#### 3. Results store

**File**: `api/results-store.js` (new)

**Intent**: The only module with saved-results SQL. All age arithmetic runs on the DB clock (`NOW()`), and writes go through `db.write`/`db.transaction`.

**Contract**:

- `saveResult({ userId, quizId, quizTitle, answered, total, parties, consentVersion }) -> id`
  - Runs in one transaction: lock the user row, insert, trim the user's rows for that quiz to the `MAX_PER_QUIZ` newest by id.
  - `parties` is `[{ id, name, percent: number|null, counted }]`, stored as JSON text.
- `listResults(userId) -> SavedResult[]`: the user's rows with `created_at > NOW() - INTERVAL RETENTION_DAYS DAY`, ordered by `id DESC`.
- `getResult(userId, id) -> SavedResult | null`: same age filter, and the row must belong to the user.
- `deleteResult(userId, id) -> boolean`: deletes only the user's own row and returns whether a row was deleted.
- `purgeExpired() -> { results: n }`: deletes rows with `created_at <= NOW() - INTERVAL RETENTION_DAYS DAY`.
- `SavedResult` is `{ id, quizId, quizTitle, savedAt (ISO string), answered, total, parties }`. Rows whose JSON fails shape validation are skipped on read and never thrown.

#### 4. Store tests

**Files**: `api/test/results-store.test.js` (new), `api/test/results-store.db.test.js` (new)

**Intent**: Pin the SQL behaviour without a DB by stubbing `db.write`/`db.query`/`db.transaction`, as `auth-store.test.js` does. Prove the cap, ownership, retention and cascade against a scratch DB, opt-in only.

**Contract**:

- **Unit tests** cover:
  - the parameterised SQL contains the age filter and the user filter;
  - the transaction order is lock → insert → boundary → trim;
  - malformed `parties_json` is skipped.
- **DB test** reuses the `AUTH_DB_TEST=1` and `/test|scratch/i` DB-name guard and the migrate step from `auth-store.db.test.js`. It checks that:
  - 11 saves keep the 10 newest;
  - another user's id gives null/false;
  - an aged row (`UPDATE ... created_at = NOW() - INTERVAL 366 DAY`) is hidden and purged;
  - deleting the user cascades.

### Success Criteria:

#### Automated Verification:

- API tests pass: `npm run test:api`
- Store unit tests cover the cap, ownership, age filter and malformed-row cases: `node --test api/test/results-store.test.js`
- Opt-in DB test passes against a scratch database: `node --test api/test/results-store.db.test.js` with `AUTH_DB_TEST=1`

#### Manual Verification:

- Migration 0012 applies cleanly to a local scratch DB in PowerShell: `cd C:\Projects\10xDEV\quiz\api`, set `$env:DB_HOST`, `$env:DB_USER`, `$env:DB_PASSWORD`, `$env:DB_NAME`, then `node migrate.js`
- `SHOW CREATE TABLE saved_results` shows the CASCADE FK to users only and no FK to quizzes

**Implementation Note**: After automated verification passes, pause for the human to confirm the migration ran on a scratch DB.

---

## Phase 2: API

### Overview

Expose save, list, get and delete for the logged-in owner. This adds a current-user helper, consent, a save rate limit, an hourly purge and 401 handling. The anonymous quiz routes are unchanged.

### Changes Required:

#### 1. Current user helper

**Files**: `api/auth-service.js`, `api/auth-routes.js`

**Intent**: Let other modules resolve the session without going through `/api/auth/*`, reusing the cookie parsing and session rules that already exist.

**Contract**:

- `auth-service.js` gains `currentUser(sessionToken) -> { id, email } | null`. It uses the same `getSession` lookup and the same best-effort `touchSession` as `me()`, and returns `null` for a missing or invalid token.
- `createAuthRoutes` returns `{ handle, currentUser(req) }`, where `currentUser(req)` calls the service with `readSessionToken(req)`.

#### 2. Scoring snapshot

**Files**: `api/quiz-data.js`, `api/handler.js`, `api/scoring.js`

**Intent**: Give the save path the same computation and party formatting as the result endpoint, plus the quiz title for the snapshot.

**Contract**:

- `getScoringData` also returns `title`. The query becomes `SELECT id, title FROM quizzes WHERE id = ?`.
- `formatParties(parties, names)` moves from `handler.js` to `scoring.js` and is exported. `handler.js` imports it, and its output stays byte-identical: the existing `handler.test.js` cases are the guard.

#### 3. Results service

**File**: `api/results-service.js` (new)

**Intent**: The business rules for saved results, with no HTTP and no SQL. Store, quiz data, clock and config are injected so tests drive every branch with fakes.

**Contract**: each method takes `(user, input)` and returns `{ status, body }` in the auth-service style.

- **`save(user, body)`**:
  - `body` is `{ quizId: positive int, answers: [...], consent: true }`.
  - Order: `consent !== true` → 422 `consent_required`; rate limit `savesPerUser` keyed by user id → 429 `rate_limited`; unknown quiz → 404 `{status:'not_found'}`; `parseAnswers` failure → 400 `invalid_request`; insufficient answers → 422 `insufficient_answers` (+ `answered`, `total`, `minAnswered`).
  - Then `store.saveResult(...)` with `consentVersion = TERMS_VERSION`, returning 201 `{ result: SavedResult }`.
- **`list(user)`**: 200 `{ results: SavedResult[] }`.
- **`get(user, id)`**: 200 `{ result }`, or 404 `{status:'not_found'}` when the result is missing, not owned or expired. These cases are indistinguishable.
- **`remove(user, id)`**: 200 `{status:'ok'}`, or 404 `{status:'not_found'}`.
- **Purge**: every method triggers the store's `purgeExpired` at most once per `PURGE_INTERVAL_MS`, never awaited, logging only a short code on failure.

#### 4. Results routes and wiring

**Files**: `api/results-routes.js` (new), `api/handler.js`, `api/app.js`

**Intent**: The HTTP layer for `/api/results`. It follows the auth routes' rules (CSRF, `no-store`, fixed error codes) and is plugged in as a new optional `createHandler` dependency.

**Contract**:

- **Routes**:
  - `POST /api/results`
  - `GET /api/results`
  - `GET /api/results/:id`
  - `DELETE /api/results/:id`
  - The id matches `([1-9]\d{0,8})`; anything else under `/api/results` is 404.
- **Order of checks**:
  1. `Cache-Control: no-store`.
  2. For POST and DELETE, `isSameOriginRequest`, else 403 `csrf_rejected` before the body is read, as in `api/auth-routes.js:95-99`.
  3. `auth.currentUser(req)`; if null, 401 `{status:'error', code:'unauthenticated'}` before the body is read.
  4. Read the JSON body (POST only); 413/400 as in `auth-routes.js:103-114`.
  5. Call the service. Store errors become 503 `unavailable` with only the short code logged.
- **Wiring**: `createHandler({ data, ping, auth, results })` delegates paths matching `/^\/api\/results(\/|$)/` to `results.handle` when `results` is present. The quiz routes still never touch `auth` or `results`. `app.js` builds the results routes from `results-store`, `quiz-data`, the results service, and `auth.currentUser`.

#### 5. API tests

**Files**: `api/test/results-service.test.js` (new), `api/test/results-routes.test.js` (new), `api/test/support/fake-results-store.js` (new)

**Intent**: Cover every branch with an in-memory fake store and the real handler on port 0. The harness logs a user in through the existing auth flow (`withAuth`-style harness with `createFakeStore`).

**Contract**: tests prove that:

- save without a session is 401, and with the wrong origin is 403;
- save without consent is 422 `consent_required`;
- below half answered is 422, unknown quiz is 404, malformed body is 400;
- the 201 body has the server-computed percents, which equal the anonymous endpoint's for the same answers;
- the stored snapshot has no answers (assert the fake store received no `answers` field);
- the 31st save within an hour is 429;
- list and get return only the caller's rows, and another user's id is 404;
- DELETE removes only the caller's row;
- every response is `no-store`;
- no `console.*` line contains answer values or emails on the success and error paths;
- the anonymous quiz routes still do no session lookup when `results` is wired (extend the test at `api/test/auth-routes.test.js:392-399`);
- `currentUser` returns null for expired and unverified sessions.

#### 6. API docs

**File**: `api/README.md`

**Intent**: Document the new endpoints next to the Accounts section.

**Contract**: a new "Saved results (`/api/results`)" table covering method/path, body, results and error codes (`unauthenticated`, `consent_required`, `insufficient_answers`, `rate_limited`, `csrf_rejected`, `not_found`). Notes on owner-only access, 10 per quiz, 365 days, the per-save consent version, and "answers are never stored or logged". The Endpoints/Accounts text that says sessions are never used outside `/api/auth` is updated to name `/api/results`.

### Success Criteria:

#### Automated Verification:

- All tests pass (app + api): `npm test`
- Results service and routes tests pass: `node --test api/test/results-service.test.js api/test/results-routes.test.js`
- Existing anonymous result tests still pass unchanged: `node --test api/test/handler.test.js`

#### Manual Verification:

- With the API running locally (dev variables from `api/README.md`) and a verified test account, a same-origin `POST /api/results` saves and `GET /api/results` returns it; without the cookie the same calls return 401
- The API console shows no answers or emails while saving, listing and deleting

**Implementation Note**: After automated verification passes, pause for the human to confirm the manual API checks.

---

## Phase 3: Front end

### Overview

Add the save panel to the result page, plus the "Moje wyniki" list and detail pages with delete and a header link. Nothing is ever written to browser storage.

### Changes Required:

#### 1. Results API and models

**Files**: `src/app/results-api.ts` (new), `src/app/quiz.models.ts`

**Intent**: A thin typed wrapper over `/api/results`, mirroring `QuizApi`.

**Contract**:

- `SavedResult { id; quizId; quizTitle; savedAt: string; answered; total; parties: PartyResult[] }`.
- Methods:
  - `save(quizId, answers: SubmittedAnswer[]) -> Observable<{ result: SavedResult }>`, which sends `{ quizId, answers, consent: true }`;
  - `list()`;
  - `get(id)`;
  - `remove(id)`.

#### 2. Save panel on the result page

**Files**: `src/app/quiz-run/quiz-run.ts`, `src/app/quiz-run/quiz-run.html`, `src/app/quiz-run/quiz-run.scss`

**Intent**: Let a logged-in user save the result shown, with explicit consent. Tell an anonymous user how to save. Keep answers in memory only.

**Contract**:

- **States.** Inject `AuthState` and `ResultsApi`. Above the existing actions (`quiz-run.html:105-108`):
  - while `!auth.ready()`, nothing;
  - when ready and `user() === null`, the hint "Aby zapisywać wyniki, zaloguj się przed rozwiązaniem quizu." with links to `/logowanie` and `/rejestracja`;
  - when logged in, the save panel.
- **Save panel.** It has:
  - an unticked consent checkbox: "Wyrażam zgodę na zapisanie tego wyniku na moim koncie. Wynik może ujawniać moje poglądy polityczne. Zgodę wycofam, usuwając wynik w „Moje wyniki”." with a link to `/polityka-prywatnosci`;
  - the line "Przechowujemy wynik przez 365 dni.";
  - a "Zapisz wynik" button, disabled until the box is ticked and while saving.
- **Cap warning.** When a result is shown and the user is logged in, call `list()` once and count results with this `quizId`. When the count is ≥ 10, show "Masz już 10 zapisanych wyników tego quizu. Zapisanie nowego usunie najstarszy." If `list()` fails, show no warning; saving still works.
- **On success**, replace the panel with "Wynik zapisany." and a link to `/moje-wyniki/:id`. A second save needs "Rozwiąż jeszcze raz".
- **Errors**:
  - 401: "Sesja wygasła. Zaloguj się ponownie, aby zapisywać wyniki." and call `auth.refresh()`;
  - 422 `consent_required`: "Zaznacz zgodę, aby zapisać wynik.";
  - 429, 5xx and status 0: through `common()`-style messages, reusing `readProblem` from `auth/auth-messages.ts`.
- **Reset**: `load()` and `restart()` reset the save state.
- **Class comment**: updated to say a save sends the answers once to the server, which stores only percentages.

#### 3. Moje wyniki pages

**Files**: `src/app/my-results/my-results.ts|html|scss` (new), `src/app/my-results/saved-result.ts|html|scss` (new), `src/app/app.routes.ts`, `src/app/app.routes.spec.ts`

**Intent**: The owner's list and detail of saved results.

**Contract**:

- **Routes**: `moje-wyniki` (title `Moje wyniki | Z kim mi po drodze`) and `moje-wyniki/:id` (title `Zapisany wynik | Z kim mi po drodze`). Both go before `**` and are added to the required-paths list in the spec.
- **List page**:
  - Items show quiz title, save date (`DatePipe`, Polish format), "Odpowiedziano na M z N pytań", and the top party or parties under the neutrality rule (Critical Implementation Details).
  - Each item links to its detail page and has "Usuń" with an inline confirm ("Usunąć ten wynik?" with Usuń/Anuluj).
  - Empty state: "Nie masz jeszcze zapisanych wyników." with a link to `/`.
  - 401: "Zaloguj się, aby zobaczyć zapisane wyniki." with a link to `/logowanie`.
- **Detail page**:
  - Shows quiz title, save date and all parties in stored order, with percent or "brak danych" and "na podstawie k z M pytań".
  - It states that saved results show scores only and that the quiz content may have changed since.
  - It has the same inline-confirm delete, which navigates to `/moje-wyniki`.
  - 404: "Nie znaleziono wyniku." with a link back. 401 shows the same message as the list.
  - It reloads when the `id` input changes, following the S-01 F2 lesson.

#### 4. Header link

**File**: `src/app/app.html`

**Intent**: Make the list reachable.

**Contract**: a `routerLink="/moje-wyniki"` "Moje wyniki" link in the logged-in branch (`app.html:5-7`), before the email.

#### 5. Specs

**Files**: `src/app/quiz-run/quiz-run.spec.ts`, `src/app/my-results/*.spec.ts` (new), `src/app/results-api.spec.ts` (new), `src/app/app.spec.ts`

**Intent**: Cover the new states with `HttpTestingController`. Keep the storage-write spy green.

**Contract**: specs prove that:

- **anonymous result**: shows the hint and no save button, and makes no `/api/results` request;
- **logged-in result**:
  - shows the panel and fires one `GET /api/results`;
  - the button is disabled until consent is ticked;
  - the POST body is `{quizId, answers, consent:true}` and the success link points to the new id;
  - the cap warning shows at 10 and not at 9;
  - the 401 message shows and calls `/auth/me`;
- **list**:
  - shows tied top parties together and "brak danych" when every percent is null;
  - delete removes the item after confirmation;
- **detail**: renders a 404 message;
- **header**: shows "Moje wyniki" only when logged in;
- **storage**: `Storage.prototype.setItem` is never called in any of these specs.

### Success Criteria:

#### Automated Verification:

- App tests pass: `npm run test:app`
- Production build succeeds: `npm run build`
- Formatting is clean on changed files: `npx prettier --check src/app`

#### Manual Verification:

- With `npm start` and the local API, a logged-in user can tick consent, save, see the confirmation, open "Moje wyniki", open the detail, and delete it
- An anonymous user sees the login hint and no save button
- After 10 saves of one quiz the warning appears, and the 11th save removes the oldest from the list
- After the session expires (or after deleting the session row), saving shows the "Sesja wygasła" message and the header switches to the logged-out links
- Pages are usable on a narrow mobile viewport

**Implementation Note**: After automated verification passes, pause for the human to confirm the manual UI checks.

---

## Phase 4: Legal texts and docs

### Overview

Bring the privacy policy and terms to version 2 so they describe saved results under an Art. 9 consent. Reset the review flag so the deploy guard blocks production until the owner approves. Update the project docs.

### Changes Required:

#### 1. Version and review flag

**Files**: `src/app/legal/legal.config.ts`, `api/auth-config.js`

**Intent**: Record that the texts changed in a way users accept anew. Make `scripts/check-go-live.mjs` block deploys until the owner has read the new texts.

**Contract**:

- `TERMS_VERSION = '2'` in both files, kept equal (`api/test/legal-config.test.js`).
- `EFFECTIVE_DATE` set to the planned deploy date; the owner confirms it during review.
- `LEGAL_REVIEWED = false`.
- New registrations then record `'2'`, and saved results record `consent_version = '2'`.

#### 2. Privacy policy

**File**: `src/app/legal/privacy-policy/privacy-policy.html`

**Intent**: Describe the new data, its basis, retention and the way to withdraw consent. The existing promises about answers stay true and unchanged.

**Contract**:

- **Section 2**: a new list item for saved results. They are kept only when the user saves with consent, and contain the quiz name, each party's agreement percent and question count, the save date and the consent version. Answers are not stored.
- **Section 3**: a new purpose, "zapisywanie wyników na Twoje żądanie", on the basis of "art. 9 ust. 2 lit. a oraz art. 6 ust. 1 lit. a RODO (wyraźna zgoda)". It notes that results may reveal political views.
- **Section 4**:
  - saved results are kept 365 days from saving;
  - at most the 10 newest per quiz are kept;
  - they are deleted together with the account;
  - backups keep them up to 31 more days.
- **Section 7**: consent can be withdrawn at any time by deleting the result in "Moje wyniki". Withdrawal does not affect the lawfulness of earlier processing.
- **Unchanged**: "Odpowiedzi w quizie nie są zapisywane" and the logs sentence.

#### 3. Terms

**File**: `src/app/legal/terms/terms.html`

**Intent**: Mention the optional saving feature for account holders.

**Contract**: section 3 (Konto) gains a sentence. A logged-in user can save a result with consent, see it only themselves, and delete it; it is kept 365 days. "Odpowiedzi nie są zapisywane" stays.

#### 4. Legal specs

**Files**: `src/app/legal/privacy-policy/privacy-policy.spec.ts`, `src/app/legal/terms/terms.spec.ts`

**Intent**: Pin the new facts.

**Contract**: the "states what is stored" list gains `365 dni`, `art. 9 ust. 2 lit. a` and `Moje wyniki`. The existing assertions stay, including 'Odpowiedzi w quizie nie są zapisywane'.

#### 5. Project docs

**Files**: `CLAUDE.md` (repo root of `quiz/`), `context/foundation/prd.md` (Open Question 8 only)

**Intent**: Keep the project state current. Record how Open Question 8 was resolved.

**Contract**:

- **`CLAUDE.md`**: the "Project state" paragraph says S-04 exists (`/api/results`, `/moje-wyniki`, 10 per quiz, 365 days, consent per save). It says S-04 needs the owner's legal review (`LEGAL_REVIEWED`) before deploy. Its list of unimplemented work no longer includes saving results.
- **`context/foundation/prd.md`**: Open Question 8 is marked resolved on 2026-11-29. A saved result is a snapshot of party scores and is not re-verifiable after positions change; answers are not stored.

### Success Criteria:

#### Automated Verification:

- All tests pass: `npm test`
- Legal config equality test passes: `node --test api/test/legal-config.test.js`
- The go-live guard fails while `LEGAL_REVIEWED` is false: `node scripts/check-go-live.mjs` exits non-zero

#### Manual Verification:

- Owner reads the version 2 privacy policy and terms, confirms the consent wording and `EFFECTIVE_DATE`, then sets `LEGAL_REVIEWED = true`, after which `node scripts/check-go-live.mjs` passes
- `/polityka-prywatnosci` and `/regulamin` render the new sections

**Implementation Note**: Deploy only after the owner flips `LEGAL_REVIEWED`.

---

## Testing Strategy

### Unit Tests:

- **Store**: SQL shape, transaction order, age filter, ownership filter, malformed JSON rows.
- **Service**: consent, rate limit, 404/400/422 branches, snapshot fields, no answers in the snapshot, purge throttling.
- **Scoring**: `formatParties` moved with unchanged behaviour (existing handler tests).
- **Front end**: save-panel states, cap warning boundary (9 vs 10), tie display, 401/404 messages, header link.

### Integration Tests:

- `results-routes.test.js`: the real handler, auth routes and results routes on port 0, logging in through `/api/auth/login` with the fake auth store, then running save/list/get/delete end to end. It covers ownership across two users and CSRF/401 ordering.
- The opt-in `results-store.db.test.js` proves the cap, retention, ownership and cascade with real SQL.

### Manual Testing Steps:

1. Run migration 0012 on a scratch DB (PowerShell steps in Phase 1).
2. Start the API with dev variables and `npm start`. Register, verify (console mailer) and log in.
3. Finish a quiz, tick consent, save, and open "Moje wyniki" and the detail. Then delete.
4. Save the same quiz 11 times and check the warning and that only 10 remain.
5. Log out and finish a quiz: check the hint and that there is no save button.
6. Check the API console for any answer or email output (there should be none).

## Performance Considerations

- **Cost per save**: one scoring read (existing queries) plus a short transaction with four statements. With a 3-connection pool and 30 saves per user per hour, load stays small at the PRD's scale (5–50 users).
- **List size**: at most 10 rows per quiz per user of a few hundred bytes. No pagination is needed.

## Migration Notes

- `0012` only adds a table, so the previous app version keeps working during deploy.
- There is nothing to backfill.
- Rollback leaves the table in place, which is harmless, per `infrastructure.md:258`.
- Never edit `0012` after it is applied anywhere; corrections go in a new migration (`api/README.md:104-110`).

## References

- Related research: `context/changes/save-quiz-result/research.md`
- Roadmap item: `context/foundation/roadmap.md:152-162` (S-04)
- PRD: FR-005, NFR privacy, Open Question 8 (`context/foundation/prd.md`)
- Similar implementation: `api/auth-store.js:131-148` (purge), `api/auth-routes.js:90-128` (route handling), `api/test/auth-routes.test.js:20-61` (harness)
- Prior change: `context/archive/2026-11-22-account-registration-login/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Storage

#### Automated

- [x] 1.1 API tests pass: `npm run test:api` — cf2982a
- [x] 1.2 Store unit tests cover the cap, ownership, age filter and malformed-row cases: `node --test api/test/results-store.test.js` — cf2982a
- [x] 1.3 Opt-in DB test passes against a scratch database: `node --test api/test/results-store.db.test.js` with `AUTH_DB_TEST=1` — cf2982a

#### Manual

- [x] 1.4 Migration 0012 applies cleanly to a local scratch DB in PowerShell — cf2982a
- [x] 1.5 `SHOW CREATE TABLE saved_results` shows the CASCADE FK to users only and no FK to quizzes — cf2982a

### Phase 2: API

#### Automated

- [x] 2.1 All tests pass (app + api): `npm test` — cf2982a
- [x] 2.2 Results service and routes tests pass: `node --test api/test/results-service.test.js api/test/results-routes.test.js` — cf2982a
- [x] 2.3 Existing anonymous result tests still pass unchanged: `node --test api/test/handler.test.js` — cf2982a

#### Manual

- [x] 2.4 Locally, a same-origin `POST /api/results` saves and `GET /api/results` returns it; without the cookie both return 401 — cf2982a
- [x] 2.5 The API console shows no answers or emails while saving, listing and deleting — cf2982a

### Phase 3: Front end

#### Automated

- [x] 3.1 App tests pass: `npm run test:app` — cf2982a
- [x] 3.2 Production build succeeds: `npm run build` — cf2982a
- [x] 3.3 Formatting is clean on changed files: `npx prettier --check src/app` — cf2982a

#### Manual

- [x] 3.4 A logged-in user can consent, save, open "Moje wyniki", open the detail, and delete it — cf2982a
- [x] 3.5 An anonymous user sees the login hint and no save button — cf2982a
- [x] 3.6 After 10 saves of one quiz the warning appears and the 11th save removes the oldest — cf2982a
- [x] 3.7 An expired session at save shows "Sesja wygasła" and the header switches to logged-out links — cf2982a
- [x] 3.8 Pages are usable on a narrow mobile viewport — cf2982a

### Phase 4: Legal texts and docs

#### Automated

- [x] 4.1 All tests pass: `npm test` — cf2982a
- [x] 4.2 Legal config equality test passes: `node --test api/test/legal-config.test.js` — cf2982a
- [x] 4.3 The go-live guard fails while `LEGAL_REVIEWED` is false: `node scripts/check-go-live.mjs` exits non-zero — cf2982a

#### Manual

- [x] 4.4 Owner reviews the version 2 texts, confirms consent wording and `EFFECTIVE_DATE`, sets `LEGAL_REVIEWED = true`, and the guard passes — cf2982a
- [x] 4.5 `/polityka-prywatnosci` and `/regulamin` render the new sections — cf2982a
