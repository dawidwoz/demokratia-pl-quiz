---
date: 2026-11-29T20:44:10+01:00
researcher: Claude Code (claude-opus-5-5)
git_commit: 24403a539d74dae70aacf9e39568871414282520
branch: main
repository: quiz (github.com/dawidwoz/demokratia-pl-quiz)
topic: "S-04 save-quiz-result: what the codebase already provides for a logged-in user to save a quiz result and see it again (owner only)"
tags: [research, codebase, api, auth, sessions, migrations, angular, quiz-run, privacy, legal]
status: complete
last_updated: 2026-11-29
last_updated_by: Claude Code (claude-opus-5-5)
last_updated_note: "Owner decided Open Questions 1–6 (2026-11-29); see Follow-up sections. No open product questions remain."
---

# Research: S-04 save-quiz-result

**Date**: 2026-11-29T20:44:10+01:00
**Researcher**: Claude Code (claude-opus-5-5)
**Git Commit**: 24403a539d74dae70aacf9e39568871414282520
**Branch**: main
**Repository**: quiz

## Research Question

Roadmap S-04 / PRD FR-005: "user can zapisać swój wynik quizu na koncie i zobaczyć go ponownie; widzi go wyłącznie właściciel" (`context/foundation/roadmap.md:152-162`). What does the codebase already do that this change must reuse or respect — API routing, sessions, the result endpoint, DB schema and migration rules, the Angular result page and auth state, privacy/legal texts — and which decisions are still open?

## Summary

- **Nothing for saved results exists yet.** No table, route, service or UI. The last migration is `0011_create_email_tokens.sql`, so the next is `0012`. The S-01 and S-03 plans put S-04 out of scope and leave no design notes for it (`context/archive/2026-11-22-account-registration-login/plan.md:33`).
- **The result can be saved without storing answers.**
  - The 200 body of `POST /api/quizzes/:id/result` has `answered`, `total`, `parties[{id,name,percent,counted}]` and `questions[{id,positions[...]}]` (`api/handler.js:131-142`).
  - `questions` lists every question of the quiz with every party's stance. It is built from all `questionRows` (`api/quiz-data.js:80-83`), not only the answered ones, so it holds no per-user answer data.
  - The user's answers are merged in only on the client (`details()` at `src/app/quiz-run/quiz-run.ts:67`).
- **No "current user" helper exists for non-auth routes.**
  - In the inspected `api/*.js`, turning a session into a user happens only inside `service.me()` (`api/auth-service.js:221-233`), and `readSessionToken` is a closure inside `createAuthRoutes`, not exported (`api/auth-routes.js:71-82`, exports at `:149`).
  - The CSRF guard (`isSameOriginRequest`) is exported but is applied only to `/api/auth/*` POSTs (`api/auth-routes.js:95-99`). The anonymous result POST has none.
  - A protected endpoint therefore needs new wiring. In the inspected `api/*.js`, the only 401 code today is `invalid_credentials` (`api/auth-service.js:203`).
- **The legal texts must change before saving ships.**
  - The privacy policy's list of account data covers only email, password hash, verification, terms acceptance, sessions and email tokens (`src/app/legal/privacy-policy/privacy-policy.html:25-40`).
  - Its purposes (`:48-58`) and retention periods (`:61-75`) do not cover saved results.
  - Saved results would be new personal data. `TERMS_VERSION` must then be raised in both `src/app/legal/legal.config.ts:10` and `api/auth-config.js:31` (the rule is in the comment at `legal.config.ts:1-7`).
  - Inference, not legal advice: a party-agreement result tied to an email may reveal political opinions, which is a special category under RODO Art. 9. The current policy cites only Art. 6(1)(b)/(f) (`privacy-policy.html:48-58`). This is an owner decision (see Open Questions).
- **PRD Open Question 8 has no proposed design anywhere.** The only trace is `context/foundation/shape-notes.md:215`.
  - Content changes ship as migrations.
  - Every FK in migrations 0004, 0005, 0006, 0010 and 0011 (all FKs in 0001–0011) is `ON DELETE CASCADE`, so a saved result that only references party/question ids can silently change meaning or vanish when content is edited.

## Detailed Findings

### API routing and the result endpoint

- One handler dispatches with ordered `if` checks on method and pathname (`api/handler.js:145-191`). Quiz ids are matched by `/^\/api\/quizzes\/([1-9]\d{0,8})$/` (`:166`, `:179`). `/api/auth/*` is delegated to `auth.handle` (`:183`), and everything else ends in a 404 `{status:'not_found'}` (`:185`).
- The dependency seam is `createHandler({ data, ping, auth })` (`api/handler.js:59-62`). The comment there says the quiz routes never use `auth`, and a test checks that anonymous quiz routes do no session lookup and set no cookie (`api/test/auth-routes.test.js:392-399`, per worker report, not re-read).
- `readJsonBody` requires `application/json` and caps the body at `MAX_BODY_BYTES = 16 * 1024` (`api/http.js:8`, `:25-58`). Callers map errors to 413 `payload_too_large` and 400 `invalid_request`. `sendJson` sets `nosniff` (`api/http.js:17-23`).
- `POST /api/quizzes/:id/result`, in order:
  1. reads the body;
  2. loads `getScoringData` (`api/quiz-data.js:89-108`);
  3. validates the answers with `parseAnswers` (`api/validate.js:18-43`);
  4. runs `computeResult` (`api/scoring.js:35`).
  - With fewer than half the questions answered it returns 422 `insufficient_answers` (`api/handler.js:121-129`); otherwise it returns 200 (`:131-142`).
  - It sets `Cache-Control: no-store` (`api/handler.js:76`, per worker report).
  - It is stateless: `api/quiz-data.js:5` says "Nothing here writes", and it only calls `query`.
  - The privacy comment at `api/handler.js:6-8` covers anonymous answers only.
- The saved-result snapshot can be fully trusted only if the server computes it. Re-running `getScoringData` → `parseAnswers` → `computeResult` is the existing trusted path. A client-posted result would be untrusted input, although only the owner could forge their own record.
- The real quiz result response is about 53 KB, with 138 positions (S-02 impl-review F6, `context/archive/2026-11-21-result-position-justification/reviews/impl-review.md`; not re-measured). That matters if `questions` is snapshotted per save.

### Sessions and auth (S-03)

- The cookie is `__Host-sid` (`sid` when `AUTH_INSECURE_COOKIES=1`), set with `Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=8h` (`api/auth-routes.js:84-88`). `readSessionToken` accepts only `/^[A-Za-z0-9_-]{43}$/` (`api/auth-routes.js:16`, `:71-82`).
- `store.getSession(tokenHash)` returns `{id,email}` only when all three hold: `expires_at > NOW()`, `last_seen_at` within `SESSION_IDLE_SECONDS`, and `email_verified_at IS NOT NULL` (`api/auth-store.js:71-80`). It does not refresh the idle timer. `touchSession` does, at most once per 60 s (`api/auth-store.js:83-89`).
- Limits are 30 min idle and 8 h absolute (`api/auth-config.js:12-15`). On the inspected path a valid session implies a verified account: login refuses unverified users with 403 `email_not_verified` (`api/auth-service.js:206`), and `getSession` filters on verification.
- `/api/auth/me` never returns 401. A logged-out caller gets `200 {user:null}` and the cookie is cleared (`api/auth-service.js:221-233`).
- Auth routes are a `ROUTES` table (`api/auth-routes.js:18-28`) dispatched by `handle` (`:90-128`). For every route `handle` sets `no-store` (`:91`). Two more things apply to POST:
  - the CSRF check runs before the body is read (`:95-99`);
  - service errors log a short code only and return 503 `unavailable` (`:125-128`).
- The `users` table has no role column (`api/migrations/0009_create_users.sql`); S-05 adds it (`context/archive/2026-11-22-account-registration-login/plan.md:33`).
- Rate limiting is an in-memory `createLimiter` (`api/rate-limit.js:8-55`). Only auth-service uses it, with the budgets in `api/auth-config.js:41-50` (per worker report). The quiz routes have no app-level limiter.

### Database and migrations

- Every table follows the same conventions: InnoDB, `utf8mb4_unicode_ci`, snake_case, `INT UNSIGNED AUTO_INCREMENT` ids, `TIMESTAMP` `*_at` columns, and named `fk_`/`uq_`/`idx_` constraints. Each FK in 0004, 0005, 0006, 0010 and 0011 is `ON DELETE CASCADE` (DB worker read all 11 files).
- User-owned tables follow the `sessions`/`email_tokens` pattern: `user_id INT UNSIGNED` with `REFERENCES users(id) ON DELETE CASCADE`. The unverified-user purge (`api/auth-store.js:136-142`) and the future S-07 deletion would therefore cascade to a new table built the same way.
- Migration rules (`api/README.md:104-110`):
  - exactly one DDL statement per file;
  - seed files are transactional;
  - the first failure stops the run;
  - migrations must stay backward-compatible with the previous app version during a deploy.
  - `migrate.js` tracks files by name in `schema_migrations`, with no checksum (DB worker, `api/migrate.js:50-54`).
- Quiz, party and question ids are numeric and chosen by hand, with real content at 101 and above (`content/README.md:33`, per worker). The generator always emits a DELETE for sample quizzes only (`api/content.js:305-311`).
- `content/README.md:60` claims "a later correction deletes and re-inserts the same ids". The generator does not do that today. That re-insert pattern, and later S-05/S-06 admin edits, would cascade-delete or silently change rows that a saved result references by FK.
- The DB pool is small (`connectionLimit` 3, `queueLimit` 50, 5 s query timeout, per worker, `api/db.js:11-17`). Writes must use `db.write`/`db.transaction`, never `query`, because `query` retries once (`api/db.js:87-102`; `context/archive/2026-11-22-account-registration-login/plan.md:24`).

### Angular front end

- Routes are eager, with no guards (`src/app/app.routes.ts:3-35`). `**` must stay last, and `app.routes.spec.ts:7-32` checks the required paths, the catch-all position and the title suffix "Z kim mi po drodze". A `/moje-wyniki` route must be added both before `**` and to that spec.
- `QuizRun` keeps answers only in `answers = signal<Record<number, Answer>>({})` (`src/app/quiz-run/quiz-run.ts:44`). The class comment forbids URL, router-state or storage writes (`:19-23`), and the spec fails on any `Storage.prototype.setItem` call (`src/app/quiz-run/quiz-run.spec.ts:78-82`).
- When the result is shown, `QuizRun` holds `quiz()` (id, title, questions, parties), `result()` (the full `QuizResult`) and `answers()`. It holds no timestamp and no content version (front-end worker).
- The result actions are "Rozwiąż jeszcze raz" and "Inne quizy" (`src/app/quiz-run/quiz-run.html:105-108`). That is the natural place for a save button.
- `AuthState` (`src/app/auth/auth-state.ts`) exposes `user` and `ready` signals and is refreshed through `/api/auth/me` at startup without being awaited. It is injected by `App` and the auth pages only, never by `QuizRun` (`context/archive/2026-11-22-account-registration-login/plan.md:57`). The header shows the account nav only after `auth.ready()` (`src/app/app.html:3-13`), so a "Moje wyniki" link fits in the logged-in branch.
- HTTP goes through `provideHttpClient(withFetch())` with no interceptors and no `withCredentials`; the cookie works because requests are same-origin. Errors are handled per component through `readProblem`/`common()` in `src/app/auth/auth-messages.ts`.
- No 401 or session-expired message exists. Sessions expire after 30 min idle, so a user who spends longer on the quiz than that, without a `me` call, reaches the result with an expired session.
- `Login.submit()` always navigates to `/` (`src/app/auth/login/login.ts:44`, per worker). An anonymous user who logs in after seeing a result therefore loses it, because answers live only in `QuizRun` memory.

### Privacy and legal texts

- The privacy policy, section 2, covers two cases (`src/app/legal/privacy-policy/privacy-policy.html:20-40`):
  - without an account, answers are not stored in the database or logs;
  - the list of account data contains no results.
- Logs hold short codes only, "bez adresów e-mail, haseł i odpowiedzi z quizu" (`privacy-policy.html:41-46`). All inspected `console.*` calls in `api/` log codes only; the one exception is the dev-only console mailer (`api/mailer.js:82`, per API worker).
- Section 3 lists two purposes and legal bases, both from Art. 6 (`privacy-policy.html:48-58`). Section 4 lists retention without saved results (`:61-75`).
- `src/app/legal/terms/terms.html:20-25` says "Z quizu korzystasz bez konta … Odpowiedzi nie są zapisywane." That statement stays true if only the result is saved. The specs assert these sentences (`privacy-policy.spec.ts:47-48`, `terms.spec.ts:45`, per prior-decisions worker).
- UI copy also refers to saving:
  - `src/app/quiz-list/quiz-list.html:4-5`: "Konto nie jest potrzebne, a Twoje odpowiedzi nie są nigdzie zapisywane". S-03 research flagged it to re-check in S-04 (`context/archive/2026-11-22-account-registration-login/research.md:92`, per worker).
  - `src/app/auth/register/register.html:17-18` already promises that an account helps "gdy będziesz chciał zapisać swój wynik".

## Code References

- `api/handler.js:6-8` – privacy comment covering anonymous answers
- `api/handler.js:59-62` – `createHandler({ data, ping, auth })`; quiz routes never use auth
- `api/handler.js:131-142` – shape of the 200 result response
- `api/handler.js:145-191` – route dispatch and the 404/500 fallbacks
- `api/quiz-data.js:61-108` – `assembleScoringData` / `getScoringData`; `details` covers every question
- `api/auth-routes.js:16-28,71-82,90-128,149` – token pattern, ROUTES table, `readSessionToken` (not exported), `handle`, exports
- `api/auth-service.js:221-233` – `me()`, the only session-to-user path
- `api/auth-store.js:71-89` – `getSession` / `touchSession`
- `api/auth-store.js:136-142` – unverified-user purge, which would cascade to user-owned tables
- `api/auth-config.js:12-15,31` – session limits; `TERMS_VERSION`
- `api/http.js:8` – 16 KB body cap
- `api/README.md:104-110` – migration rules
- `api/content.js:305-311` – the generator deletes sample quizzes only
- `src/app/quiz-run/quiz-run.ts:19-23,44` – answers only in memory
- `src/app/quiz-run/quiz-run.html:105-108` – result action buttons
- `src/app/quiz-run/quiz-run.spec.ts:78-82` – storage-write spy
- `src/app/app.html:3-13` – account nav
- `src/app/legal/privacy-policy/privacy-policy.html:20-75` – data, purposes, retention
- `src/app/legal/legal.config.ts:1-10` – `TERMS_VERSION` rule

## Architecture Insights

- New behaviour reaches the API as an injected dependency of `createHandler`. Tests drive a real server on port 0 with in-memory fakes (`api/test/support/fake-auth-store.js`), and `npm test` needs no database. Real-SQL tests are opt-in with `AUTH_DB_TEST=1` and a DB name matching `/test|scratch/i`.
- There are two ways to protect a new endpoint. Neither is the existing convention, so the plan must choose:
  - add it to the auth `ROUTES` table, which gives CSRF, `no-store`, the session token and 503 mapping, but ties the route to `auth-service`;
  - build a separate results module that reuses an exported `readSessionToken` or a new `currentUser(token)` service method plus `isSameOriginRequest`.
- Public errors use fixed snake_case codes with `{status:'error', code}`, and the real cause goes only to `console.error`.
- On the front end, state lives in signals with thin `Observable` API wrappers and per-component error mapping. `AuthState` and `QuizRun` must not write to browser storage.

## Historical Context (from prior changes)

- `context/archive/2026-11-22-account-registration-login/plan.md:33-37`
  - It puts S-04, S-07, S-08 and the admin role out of scope.
  - It keeps the anonymity contract: quiz answers are never stored, logged or kept in storage. This is still supported by the current code (`api/handler.js:6-8`, `api/quiz-data.js:5`).
  - It records no IP storage.
  - It notes the RODO/DPA decision as the user's choice, not legal advice. Still supported.
- `context/archive/2026-11-22-account-registration-login/plan.md:24` – write through `db.write`/`db.transaction`. Supported (`api/db.js:87-102`).
- `context/archive/2026-11-22-account-registration-login/plan.md:57` – `AuthState` is injected only by `App` and the auth pages. Supported as of this commit (front-end worker grep).
- `context/archive/2026-11-11-s-01/plan.md:30,49` – S-01 put accounts and saving out of scope and kept the anonymous result route stateless. Supported: the route is unchanged, so saving needs a separate, explicit call.
- `context/archive/2026-11-21-result-position-justification/reviews/impl-review.md`:
  - F1: a result without `questions` crashes the view. A saved-result view must tolerate older or partial shapes.
  - F3: migration 0008 deleted more parties than intended.
  - F6: the response is about 53 KB.
- `context/foundation/lessons.md` – the single lesson: whenever a migration is added, remind the user how to test it locally in PowerShell against a scratch DB.
- `context/foundation/infrastructure.md:240` – RODO item 7. vh.pl hosts in the EU, keeps backups up to 31 days, and has no DPA; users are informed through the policy instead.

## Related Research

- `context/archive/2026-11-22-account-registration-login/research.md` – S-03 auth research
- `context/archive/2026-11-11-s-01/research.md` – S-01 quiz/API research

## Open Questions

Owner decisions for `/10x-plan`. None of these is settled in code or documents.

1. **What is saved (PRD Open Question 8)?** — **Decided 2026-11-29 (owner): option (b), party scores plus the quiz they relate to; see Follow-up below.** Options observed:
   - (a) a full server-computed snapshot including `questions` positions: about 53 KB per save, and verifiable later;
   - (b) only `answered/total/parties` plus the quiz title and a timestamp: small, but the "why" view cannot be rebuilt once positions change;
   - (c) answers, which is FR-006 (nice-to-have). This would contradict the current policy and terms text and the anonymity comments.
2. **Who computes the saved result?** Either the server recomputes it from answers sent with the save request (answers in transit only, never stored), or the client posts its `QuizResult` (untrusted, owner-only).
3. **How are saved results tied to content?**
   - An FK to `quizzes.id` with `ON DELETE CASCADE` follows the schema pattern, but content re-seeds or admin deletes would erase saved results.
   - `RESTRICT` would block such migrations.
   - Storing no FK keeps the snapshot independent of content.
4. **Legal basis and texts.**
   - Does a saved party-agreement result count as data revealing political opinions (RODO Art. 9), needing explicit consent at save time?
   - What retention applies?
   - Raise `TERMS_VERSION` (forcing re-acceptance) or not? And what happens to existing accounts that accepted version 1?
   - This is an owner/legal decision.
5. **Flow from an anonymous result to login.** Should an anonymous user be able to log in and still save the result they just got? Today `Login` navigates to `/` and the answers are lost. Keeping them would require holding them somewhere other than `QuizRun` memory, without breaking the no-storage rule.
6. **Limits and handling.**
   - Can a user save the same quiz several times?
   - What is the per-user cap or rate limit?
   - How does the UI behave on an expired session (no 401 handling exists)?
   - Is deleting a single saved result in scope, or left to S-07?

## Follow-up: owner decisions (2026-11-29)

### Open Question 1: decided

The owner chose to save **only the party scores and the quiz they relate to** (option b). Answers and per-question positions are not saved.

What this means for the plan (inferred from the findings above, to be confirmed in `/10x-plan`):

- **Fields to save.** From the 200 body (`api/handler.js:131-142`): `answered`, `total`, and for each party `id`, `name`, `percent` (null means "brak danych") and `counted`, plus the quiz id and a save timestamp.
  - That is a few hundred bytes per save, against the ~53 KB full response.
  - Snapshotting the party and quiz names lets the result still render if the content migrations or S-05/S-06 admin edits later rename or remove a party or quiz.
- **The PRD/legal promise stays true.** Saving no answers keeps the PRD's anonymity NFR, the comments at `api/handler.js:6-8` and `api/quiz-data.js:5`, and the sentences in `terms.html:20-25` and `privacy-policy.html:20-23`. The policy still needs a new data category, purpose and retention line for saved results (Open Question 4 still stands).
- **The "Dlaczego taki wynik" view** (`src/app/quiz-run/quiz-run.html:52-104`) cannot be rebuilt for a saved result. A saved-result view shows the scores with "na podstawie k z M pytań" and the save date.
- **Open Question 2 still stands.** If the server recomputes, the save request has to carry the answers in transit. A client-posted score is only as trustworthy as the client.
- **Open Question 3 becomes concrete.** Should the quiz reference be an FK to `quizzes.id`? With `ON DELETE CASCADE`, a deleted quiz removes its saved results. With no FK, plus a snapshot of the quiz title, they survive.

Questions 2–6 remain open.

### Open Questions 2–6: decided (2026-11-29, owner)

2. **Who computes and how it is stored.** The server recomputes.
   - The save request carries the answers in transit only. The server runs the existing trusted path, `getScoringData` → `parseAnswers` → `computeResult` (`api/handler.js:74-130`, `postResult`), and then discards the answers.
   - It stores each party's score as a percentage: the same rounded integer as `formatParties` (`api/handler.js:43-57`), or null for "brak danych", plus `counted`.
   - Consequences:
     - Answers must still never be logged, which matches the existing console-spy tests in `api/test/handler.test.js`.
     - A save with fewer than half the questions answered gets the same 422 `insufficient_answers` as the result endpoint (`api/handler.js:121-129`).
3. **Saved results survive quiz or party deletion.**
   - A saved result must not cascade-delete with `quizzes`/`parties`. Use either no FK to `quizzes.id`, or a nullable `quiz_id` with `ON DELETE SET NULL`. The second would be the first non-CASCADE FK in the schema; this is the plan's choice.
   - The quiz title and party names are copied at save time.
   - The `user_id` FK keeps `ON DELETE CASCADE` (the sessions/email_tokens pattern), so account deletion and the unverified-user purge still remove a user's results.
4. **Legal.** The owner treats saved results as political-opinion data under RODO Art. 9. Inference for the plan, not legal advice: this points to explicit consent under Art. 9(2)(a), asked at save time, separate from account terms, and withdrawable. Required changes:
   - **Raise `TERMS_VERSION`** to `'2'` in both `src/app/legal/legal.config.ts:10` and `api/auth-config.js:31`. The test in `api/test/legal-config.test.js` checks that they match.
     - Inspected code: `terms_version` is written only at registration (`api/auth-service.js:116-120`, `api/auth-store.js:28-32`). Nothing checks or re-asks existing users who accepted `'1'`.
     - Whether existing accounts must re-accept before saving is for the plan to decide. Per-save explicit consent may cover the Art. 9 part.
   - **Retention 365 days.** Saved results are deleted 365 days after the save, and the policy's section 4 gains that line (`privacy-policy.html:61-75`).
     - Existing housekeeping is `purgeExpired` (`api/auth-store.js:131-148`), triggered at most once an hour by register/login via `maybePurge` (`api/auth-service.js:66-74`), never awaited.
     - A results purge can hook into the same place, or also run on save/list. Results must not be visible after day 365 even if no purge has run, for example by filtering reads by date.
     - Backups keep data up to 31 more days (`privacy-policy.html:71-72`).
   - **Policy text.** Section 2 must list saved results as stored account data, section 3 the purpose with its Art. 9(2)(a) basis, section 4 the retention. The specs `privacy-policy.spec.ts` / `terms.spec.ts` must follow. "Odpowiedzi nie są zapisywane" stays true. `LEGAL_REVIEWED` and `scripts/check-go-live.mjs` gate the deploy again after the owner reviews.
5. **An anonymous result does not survive login.** Saving is offered only to a user who is already logged in when the result is shown. No answer hand-off across login, so the no-storage rule for `QuizRun` (`src/app/quiz-run/quiz-run.ts:19-23`, spy at `quiz-run.spec.ts:78-82`) stays as is.
   - Inferred UI consequences: an anonymous user sees no save button, or a hint to log in before taking the quiz.
   - An expired session at save time needs a 401 path and message. No 401 handling exists today.
6. **Keep the 10 latest saves per user per quiz.** An 11th save of the same quiz by the same user deletes that user's oldest saved result for that quiz.
   - Insert and trim should run in one `db.transaction` (`api/db.js:108-128`) so concurrent saves cannot exceed the cap. An index on `(user_id, quiz_id, created_at)` suits both the trim and the "my results" list.
   - Because of Decision 3, "per quiz" for a deleted quiz is defined by the stored quiz id or the snapshot, not by a live FK row.

No owner decisions remain open from this research. Implementation details (endpoint paths, module placement, the 401 code name, consent UI wording) belong to `/10x-plan`.
