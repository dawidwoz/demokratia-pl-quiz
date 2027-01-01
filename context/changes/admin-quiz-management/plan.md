# Admin quiz management (S-05) Implementation Plan

## Overview

An admin can create and change a quiz in the app: title, description, parties, and questions with their source and weight (1-3). A new quiz is a hidden draft until the admin publishes it. This is the first slice with an admin role, so the role, the way to grant it, and the server-side access rules are part of it. Roadmap S-05, PRD FR-009.

The work lands in two pull requests: **PR 1** = phases 1-3 (database, role, API), **PR 2** = phases 4-6 (panel, texts).

## Current State Analysis

- **No admin role.** `users` has no role column (`api/migrations/0009_create_users.sql:1-10`). The session query, `currentUser` and login each build `{id, email}` themselves (`api/auth-store.js:73-82`, `api/auth-service.js:224,234-246`).
- **No draft state.** A quiz is public once it has one question (`api/quiz-data.js:14,42,106`).
- **Content enters through migrations only.** The quiz in `0008_seed_real_quiz.sql` has 20 questions and 8 parties. Each question has at least 5 stances, and each party has a stance on at least 9 questions.
- **Deleting a question deletes its stances** (`api/migrations/0006_create_positions.sql:10`). Saved results are snapshots and are not affected by quiz edits.
- **Database tests do not run in CI.** They need `AUTH_DB_TEST=1` and a scratch database.

## Desired End State

- An admin sees "Panel admina" in the header, opens `/admin/quizy`, and can create, edit, preview, publish and unpublish a quiz.
- Visitors see published quizzes only, in the list, on the quiz page and when a result is computed or saved.
- A published quiz always meets the publication rule:
  - at least 8 questions and at least 2 parties;
  - each question has at least one stance from a party of this quiz;
  - each party of this quiz has a stance on at least one of its questions.
- While a quiz is published, its title, description, question texts, sources, weights and order can change. Adding or removing questions and changing parties requires unpublishing first.
- Anyone without the role gets 401 or 403 from each admin endpoint, and a revoked admin loses access from the next request.
- Saving never removes a question, or its stances, unless the admin removed that question.

Verify with `npm test`, the database tests (now also in CI) and the manual steps of each phase.

### Key Discoveries:

- `db.transaction()` is enough for an atomic save (`api/db.js:108-128`); the pool has 3 connections.
- `UNIQUE (quiz_id, sort_order)` collides when rows are renumbered one by one (`api/migrations/0005_create_questions.sql:10`).
- `/api/results` is the pattern to follow: check order in `api/results-routes.js:43-98`, service returning `{status, body}`, SQL only in the store.
- The 16 KiB body limit has no per-route setting (`api/http.js:8,39`).
- `AuthState.user` ignores any change other than id and email (`src/app/auth/auth-state.ts:19-21`), and `recheck()` does nothing once the user is `null` (`auth-state.ts:44-50`).
- `app.routes.spec.ts:29-33` requires a title on each top-level route.
- Generated content migrations name their columns explicitly (`api/content.js:313-317`), so a new column takes its default there.

## What We're NOT Doing

- Adding or editing party stances, and adding new parties (S-06). **Consequence:** a quiz created in S-05, or a question added to the current quiz, cannot be published until S-06 exists.
- Granting or revoking the role in the panel. That is the script only.
- Deleting a quiz. It can only be unpublished.
- Storing who changed what. Only the time of the last change is kept.
- Requiring a confirmation when a question's text changes. The form shows a warning and the save goes through (owner's decision).
- Taking a draft quiz as a user, with a result. The preview only shows the questions.
- Draft autosave, or storing anything in the browser.
- Making the public quiz reads transactional. A read that overlaps a save can mix old and new text or weights for that one request; the question set cannot change while a quiz is published.

## Implementation Approach

The server owns the rules; the panel only shows them earlier. The whole quiz is saved in one request and one transaction, guarded by a version number. Validation rules are extracted from the content validator, so the panel and the JSON files share one set.

Public quiz routes stay session-free. Admin endpoints live under `/api/admin/` in their own module.

## Critical Implementation Details

- **Saving questions.** In one transaction: lock the quiz row (`FOR UPDATE`), check the version, delete the explicitly removed questions, shift the remaining `sort_order` values by a large offset, update existing questions by id, insert new ones, and bump the version. Never use `REPLACE`, `ON DUPLICATE KEY UPDATE` or delete-and-reinsert: they can remove or overwrite rows that carry stances.
- **Explicit removals.** The save request lists `removedQuestionIds`. Stored questions that are neither sent nor listed make the whole request fail with 400. A form bug therefore cannot silently delete stances.
- **Lost session while editing.** The editor keeps the user id it loaded with and does not react to `auth.user()` becoming `null`. After a 401 the admin logs in again in another tab and saves from the same form.
- **Publishing default.** Existing quizzes must become published and later ones drafts. The column is added with default 1 and the default is changed to 0 in the next migration, so no data update is needed.

## Phase 1: Database and CI

### Overview

Add the role, the published state and the version, hide drafts from the public, and run the database tests in CI.

### Changes Required:

#### 1. Migrations

**File**: `api/migrations/0013_add_user_role.sql`, `0014_add_quiz_publishing.sql`, `0015_quizzes_draft_by_default.sql`

**Intent**: Add the columns this slice needs without changing what visitors see today. One statement per file, because DDL cannot be rolled back.

**Contract**:
- 0013: `users.role ENUM('user','admin') NOT NULL DEFAULT 'user'`.
- 0014: `quizzes.published TINYINT(1) NOT NULL DEFAULT 1`, `quizzes.version INT UNSIGNED NOT NULL DEFAULT 1`, `quizzes.updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`.
- 0015: the default of `quizzes.published` becomes 0.

#### 2. Public readers

**File**: `api/quiz-data.js`

**Intent**: Treat an unpublished quiz exactly like an unknown one in all three readers.

**Contract**: `listQuizzes`, `getQuiz` and `getScoringData` require `published = 1`. Response shapes do not change. Unpublished means 404 for the quiz, for its result and for saving a result.

#### 3. Content generator

**File**: `api/content.js`, `api/test/content.test.js`

**Intent**: Keep generated content migrations working: their content is validated as complete, so their quiz is published.

**Contract**: `renderSeedSql` inserts `published` = 1. Applied migrations are not edited.

#### 4. Database tests in CI

**File**: `api/package.json`, `.github/workflows/test.yml`, `api/test/quiz-data.db.test.js`

**Intent**: Prove the SQL on a real MariaDB for each pull request, including the two existing database test files.

**Contract**:
- New script `test:db`: runs `test/*.db.test.js` one file at a time (`--test-concurrency=1`), because the files delete all users.
- The workflow starts a MariaDB 11.4 service with a database named `quiz_test` and throwaway credentials, and runs `test:db` after `npm test`. `npm test` itself stays database-free.
- The new file checks that the seeded quiz is published after migrating, that a new row is a draft, and that a draft is absent from all three readers.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- Database tests pass in CI on MariaDB, with none skipped: `npm --prefix api run test:db`
- The seeded quiz is still returned by the public list, quiz and scoring reads after the migrations
- An unpublished quiz is missing from the list and gives `null` in the quiz and scoring reads

#### Manual Verification:

- Migrations 0013-0015 apply on a local scratch database in PowerShell (steps from `context/foundation/lessons.md`), and a second run prints `no pending migrations`
- The quiz list, a quiz and its result work locally as before

**Implementation Note**: Pause after the automated checks for the manual confirmation before the next phase.

---

## Phase 2: Admin role

### Overview

The API and the front end know who is an admin, and a script with a manual workflow grants and revokes the role.

### Changes Required:

#### 1. Role in the session

**File**: `api/auth-store.js`, `api/auth-service.js`, `api/test/support/fake-auth-store.js`, and the auth tests that assert `{id, email}`

**Intent**: Read the role from the database with each session lookup, so revoking works from the next request.

**Contract**: `getSession`, `currentUser`, `GET /api/auth/me` and the login response return `{id, email, role}` with `role` being `'user'` or `'admin'`. Registration cannot set a role; a `role` in the request body is ignored.

#### 2. Role script

**File**: `api/scripts/set-admin.js`, `api/test/set-admin.test.js`, `api/test/set-admin.db.test.js`

**Intent**: Create the first admin and manage later ones without a panel.

**Contract**: `node scripts/set-admin.js grant|revoke <user-id>`.
- It takes a numeric id only and prints the id and the outcome, never an email.
- `grant` refuses an unknown or unverified account. Repeating it changes nothing and succeeds.
- `revoke` refuses to remove the last admin. The check and the change happen in one transaction that locks the admin rows.
- It exits non-zero on refusal or error and uses `DB_*` like `migrate.js`.

#### 3. Workflow

**File**: `.github/workflows/set-admin.yml`

**Intent**: Run the script on the host with the existing production secrets, so nobody types the database password.

**Contract**: `workflow_dispatch` with `action` (choice: grant, revoke) and `user_id`. The id must match `^[1-9][0-9]{0,8}$` before use. It uses the `production` environment, the same pinned SSH setup and stdin credentials as `deploy-vhpl.yml:196-224`, and the same concurrency group, so it never overlaps a deploy. Inputs reach the shell through `env`, not through expression interpolation.

#### 4. Front-end user model

**File**: `src/app/auth/auth.models.ts`, `src/app/auth/auth-state.ts` and its spec

**Intent**: Make the role available to the panel and react when it changes.

**Contract**: `AuthUser` gains `role: 'user' | 'admin'`, and the `user` signal's equality includes it.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- Login and `/api/auth/me` return the role, and a `role` sent at registration has no effect
- A role change in the database is visible on the next request of the same session (database test)
- The script grants, refuses unverified and unknown accounts, and refuses to revoke the last admin (database test)

#### Manual Verification:

- On the scratch database, granting and revoking the role with the script changes `/api/auth/me` for a logged-in user without a new login

**Implementation Note**: Pause after the automated checks for the manual confirmation before the next phase.

---

## Phase 3: Admin API

### Overview

Endpoints to list, read, create, save, publish and unpublish quizzes, with each rule enforced on the server.

### Changes Required:

#### 1. Shared rules

**File**: `api/quiz-rules.js`, `api/content.js`, `api/test/quiz-rules.test.js`

**Intent**: One set of limits for the JSON validator and the panel, plus the publication rule as a pure function.

**Contract**:
- Field checks return reason codes (`required`, `too_long`, `invalid_url`, `invalid_date`, `future_date`, `invalid_weight`). `content.js` turns them into its current English messages, so the existing content tests pass unchanged.
- Limits: title 200, description 2000 (new, panel only), question text 500, source label 255, source URL 500 and optional, source date required, weight 1-3, at most 100 questions (new, panel only). Lengths are counted in characters. The panel API trims text.
- `publishProblems(quiz)` returns a list of `{code, questionId?, partyId?}` with the codes `too_few_questions`, `too_few_parties`, `question_without_stance`, `party_without_stance`. Stances of parties outside the quiz do not count.

#### 2. Store

**File**: `api/admin-quiz-store.js`, `api/test/admin-quiz-store.db.test.js`

**Intent**: All SQL for the panel, following the saving rules in "Critical Implementation Details".

**Contract**: list quizzes, list parties, read one quiz with the stance count per question and per party, create, save, set published. Writes run in one transaction and return the quiz as stored. A stale version, a structure change in a published quiz and an unmet publication rule are checked inside that transaction and reported as distinct results, not as generic errors.

#### 3. Service, routes and wiring

**File**: `api/admin-service.js`, `api/admin-routes.js`, `api/admin-config.js`, `api/handler.js`, `api/app.js`, `api/http.js`, `api/test/admin-routes.test.js`

**Intent**: Expose the panel operations to admins only.

**Contract**:

| Method and path | Body | Success |
| --- | --- | --- |
| `GET /api/admin/quizzes` | - | `200 {quizzes: [{id, title, published, questionCount, partyCount, updatedAt}]}` |
| `GET /api/admin/parties` | - | `200 {parties: [{id, name}]}` |
| `GET /api/admin/quizzes/:id` | - | `200 {quiz}` |
| `POST /api/admin/quizzes` | quiz fields | `201 {quiz}`, always a draft |
| `POST /api/admin/quizzes/:id` | quiz fields, `version`, `removedQuestionIds` | `200 {quiz}` |
| `POST /api/admin/quizzes/:id/publish` and `/unpublish` | `{version}` | `200 {quiz}` |

- Quiz fields: `title`, `description`, `partyIds`, `questions: [{id or null, text, weight, source: {label, url, date}}]`; array order is the question order. The returned `quiz` adds `id`, `published`, `version`, `updatedAt`, `stanceCount` per question and `problems` (from `publishProblems`).
- POST is used for saving because PUT through the host is unverified.
- Check order: route 404, same-origin 403 `csrf_rejected`, session 401 `unauthenticated`, role 403 `forbidden`, `X-Quiz-User` 409 `account_changed`, then the body. GET requests skip the same-origin and `X-Quiz-User` checks.
- `422 invalid_quiz` with `errors: [{path, reason}]`, for example `questions.3.text`. `409 quiz_changed` for a stale version. `422 quiz_published` for a structure change in a published quiz. `422 not_publishable` with `problems`. `400 invalid_request` for malformed bodies, unknown party ids, question ids of another quiz, and missing questions not listed as removed.
- Drafts may be incomplete as a whole (no questions, no parties), but each question sent must be valid.
- `readJsonBody` gets an optional limit; the admin routes use 512 KiB and read the body only after the role check. Other routes keep 16 KiB.
- At most 120 writes per admin per hour. Responses are `no-store`. Logs hold short error codes only.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- Each admin endpoint answers 401 without a session and 403 `forbidden` for a normal user, and each POST answers 403 for a cross-origin request
- Saving text, weight, source and order keeps question ids and all stances (database test)
- A failed save leaves the quiz unchanged, and omitting a question without listing it as removed is refused (database test)
- Two saves with the same version: the second gets 409 and changes nothing (database test)
- The publication rule and the structure lock hold for each listed problem code, and the seeded quiz can be unpublished and published again (database test)
- Existing content validator tests pass without changes to their expectations
- A 100-question quiz with Polish text at the field limits fits in the admin body limit

#### Manual Verification:

- PR 1 is reviewed, merged and deployed, and the public site works as before
- The future admin resets their password, and the production role is then granted by user id with the workflow
- `GET /api/admin/quizzes` in production returns the quiz list for the admin and 403 for a normal account

**Implementation Note**: PR 1 ends here. Its deploy also ships the account email fix (PR 15), which must be live before the first admin is created. Pause for the manual confirmation before phase 4.

---

## Phase 4: Quiz list and editor

### Overview

The admin pages for listing, creating and editing quizzes.

### Changes Required:

#### 1. Routes, access and API service

**File**: `src/app/app.routes.ts`, `src/app/app.html`, `src/app/admin/admin-api.ts`, `src/app/admin/admin.models.ts`, `src/app/admin/admin-messages.ts`, and specs

**Intent**: Add the panel without growing the bundle that quiz takers download.

**Contract**:
- Lazy top-level routes `admin/quizy`, `admin/quizy/nowy`, `admin/quizy/:id`, each with a Polish title ending in the site name.
- The header shows "Panel admina" for admins only.
- Pages wait for `auth.ready()`. Logged-out visitors see a login notice; users without the role see "Brak dostępu". Nothing is loaded for them.
- Write requests send `X-Quiz-User`. Each error code of phase 3 has its own Polish message.

#### 2. Quiz list

**File**: `src/app/admin/quiz-admin-list/`

**Intent**: Show all quizzes and their state, and lead to editing and creating.

**Contract**: Title, "Opublikowany" or "Wersja robocza", number of questions and parties, last change, link to the editor, "Nowy quiz".

#### 3. Editor

**File**: `src/app/admin/quiz-editor/`, `src/app/admin/unsaved-changes.guard.ts`

**Intent**: Edit the whole quiz on one page and save it with one button.

**Contract**:
- Reactive form with a `FormArray`. Each question is a collapsible card with text, weight, source label, URL and date. Cards with errors open on a failed save, and focus moves to the first invalid field.
- Questions move with up and down buttons; focus stays on the moved question and the new position is announced to screen readers.
- Parties are checkboxes from the existing list.
- Weight is a select, default 2, with the hint: "Domyślnie 2. Wagę 1 lub 3 wybierz tylko ze względu na skutki dla obywateli, nigdy ze względu na stanowiska partii."
- Changing the text of a question that has stances shows a warning with their number. It does not block saving.
- Removing a question takes two steps and names the number of stances that will be deleted.
- In a published quiz, adding and removing questions and the party checkboxes are disabled, with an explanation.
- Server errors from `errors[].path` appear next to their fields.
- After 401, 409 or a network error the form keeps its content. On `quiz_changed` the admin is told to copy their changes and reload.
- Leaving with unsaved changes asks first, both in the app and when closing the tab. Nothing is written to browser storage.
- Styles stay in component files and use the existing CSS variables, to avoid conflicts with the `quiz-szlak-theme` change.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- The production build passes within the bundle budgets, and the admin code is in separate lazy chunks: `npm run build`
- Specs cover access states, mapping of server errors to fields, `removedQuestionIds`, the published-quiz lock, and a form that survives 401 and 409
- No browser storage writes in the editor (`watchStorageWrites`)

#### Manual Verification:

- Creating a draft with 8 questions, reordering them and editing them again works, and the draft is not visible on the public list
- Editing text, weight and order of a local copy of the current quiz keeps all stances in the result view
- After the session ends, logging in again in another tab lets the open form be saved
- The editor works with the keyboard only, at mobile width, and in light and dark mode

**Implementation Note**: Pause after the automated checks for the manual confirmation before the next phase.

---

## Phase 5: Publishing and preview

### Overview

The admin sees what is missing, publishes or unpublishes, and can read the questions as a list before publishing.

### Changes Required:

#### 1. Publishing

**File**: `src/app/admin/quiz-editor/`

**Intent**: Make the publication rule visible before the admin runs into it.

**Contract**:
- A panel lists `problems` in Polish, naming the question or party. "Opublikuj" is disabled while there are problems or unsaved changes.
- While stances cannot be added in the panel (before S-06), stance problems explain that.
- "Wycofaj z publikacji" takes two steps. It warns that the quiz disappears from the site, that people taking it now will not get a result, and, when it is the only published quiz, that the site will have no quiz.

#### 2. Preview

**File**: `src/app/admin/quiz-preview/`, `src/app/app.routes.ts`

**Intent**: Let the admin proofread the saved questions in reading order.

**Contract**: Lazy route `admin/quizy/:id/podglad`. Read-only: title, description, and each question with its source link and date. No answers, weights or stances. It shows the last saved version and uses the admin API only.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- Specs cover each problem code, the disabled publish button, the two-step unpublish and the "only published quiz" warning
- The preview requests only the admin endpoint and renders no weights or stances

#### Manual Verification:

- On a local copy, unpublishing the current quiz hides it from the list and from its direct link, and publishing brings it back with the same result for the same answers
- A new draft without stances shows readable reasons why it cannot be published
- The preview reads correctly on desktop and mobile width

**Implementation Note**: Pause after the automated checks for the manual confirmation before the next phase.

---

## Phase 6: Texts and documentation

### Overview

Bring the privacy policy, product documents and content instructions in line with the panel.

### Changes Required:

#### 1. Privacy policy

**File**: `src/app/legal/privacy-policy/privacy-policy.html`, `src/app/legal/legal.config.ts`

**Intent**: Add the account role to the list of account data. The document version stays at 2 (owner's decision).

**Contract**: One sentence in section 2. `LEGAL_REVIEWED` becomes `false` until the owner has read the text, which blocks deploys. `TERMS_VERSION` does not change.

#### 2. Product and technical documents

**File**: `context/foundation/prd.md`, `context/foundation/roadmap.md`, `CLAUDE.md`, `api/README.md`, `content/README.md`

**Intent**: Record the decisions and remove instructions that no longer hold.

**Contract**:
- PRD: first admin and role script (Access Control, Open Question 4), weight rule (Business Logic, Open Question 6), publication rule.
- Roadmap: answers to Open Questions 4 and 6; parties are chosen in S-05, while new parties and stances belong to S-06.
- `api/README.md`: admin endpoints, role script and workflow, `test:db`, the smoke-check and rollback notes below.
- `content/README.md` and `api/README.md`: the database is the source of truth for a quiz once it is live. The JSON generator is for new quizzes, and corrections are made in the panel. Remove the claim that a correction re-inserts the same ids.
- `CLAUDE.md`: project state and commands.

### Success Criteria:

#### Automated Verification:

- App and API tests pass: `npm test`
- The deploy guard fails while `LEGAL_REVIEWED` is `false`: `node scripts/check-go-live.mjs`

#### Manual Verification:

- The owner reads the privacy policy sentence and sets `LEGAL_REVIEWED` back to `true`
- PR 2 is merged and deployed, and the admin makes one small edit in production and sees it on the public quiz

---

## Testing Strategy

### Unit Tests:

- Rules: each field limit at and just over the boundary, a date of today and tomorrow, URLs with other schemes, each publication problem, 7 and 8 questions.
- Service and routes: real HTTP handler with in-memory stores, as in `api/test/results-routes.test.js:26-86`.

### Integration Tests:

- Database tests for the role, drafts, saving, versions and publishing, run locally and in CI. Each test creates its own quiz and removes it afterwards.

### Manual Testing Steps:

1. Grant the role on a scratch database, log in, open `/admin/quizy`.
2. Create a draft, reorder questions, save, reload, check the order.
3. Open the same quiz in two tabs, save in both, and check that the second is refused and keeps its content.
4. Unpublish and publish the current quiz locally; compare a result before and after.
5. Revoke the role while the editor is open and try to save.

## Performance Considerations

A save of a 20-question quiz runs about one statement per question on one of the 3 pooled connections. With few admins this is acceptable. Validation happens before the transaction opens, so the connection is held only for SQL. Public reads gain one indexed-row condition.

## Migration Notes

- Migrations only add columns. Older code keeps working against the new schema.
- **Rollback shows drafts.** Code from before PR 1 ignores `published`, so a rollback would make drafts with questions public. Before rolling back past PR 1, check for drafts that have questions.
- **Unpublishing the only quiz** makes the deploy smoke check fail, because it expects at least one quiz (`.github/workflows/deploy-vhpl.yml:262-265`). The deploy itself is finished by then.
- After changing a migration, remind the user of the local PowerShell test from `context/foundation/lessons.md`.

## References

- Research: `context/changes/admin-quiz-management/research.md`
- Similar implementation: `api/results-routes.js:43-98`, `src/app/my-results/my-results.ts`
- Previous plan with the same layers: `context/archive/2026-11-29-save-quiz-result/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Database and CI

#### Automated

- [x] 1.1 App and API tests pass: `npm test` — 5593b2a
- [x] 1.2 Database tests pass in CI on MariaDB, with none skipped: `npm --prefix api run test:db` — 5593b2a
- [x] 1.3 The seeded quiz is still returned by the public list, quiz and scoring reads after the migrations — 5593b2a
- [x] 1.4 An unpublished quiz is missing from the list and gives `null` in the quiz and scoring reads — 5593b2a

#### Manual

- [x] 1.5 Migrations 0013-0015 apply on a local scratch database in PowerShell (steps from `context/foundation/lessons.md`), and a second run prints `no pending migrations`
- [x] 1.6 The quiz list, a quiz and its result work locally as before

### Phase 2: Admin role

#### Automated

- [x] 2.1 App and API tests pass: `npm test` — ea8a1f9
- [x] 2.2 Login and `/api/auth/me` return the role, and a `role` sent at registration has no effect — ea8a1f9
- [x] 2.3 A role change in the database is visible on the next request of the same session (database test) — ea8a1f9
- [x] 2.4 The script grants, refuses unverified and unknown accounts, and refuses to revoke the last admin (database test) — ea8a1f9

#### Manual

- [x] 2.5 On the scratch database, granting and revoking the role with the script changes `/api/auth/me` for a logged-in user without a new login — ea8a1f9

### Phase 3: Admin API

#### Automated

- [x] 3.1 App and API tests pass: `npm test` — c64c0cd
- [x] 3.2 Each admin endpoint answers 401 without a session and 403 `forbidden` for a normal user, and each POST answers 403 for a cross-origin request — c64c0cd
- [x] 3.3 Saving text, weight, source and order keeps question ids and all stances (database test) — c64c0cd
- [x] 3.4 A failed save leaves the quiz unchanged, and omitting a question without listing it as removed is refused (database test) — c64c0cd
- [x] 3.5 Two saves with the same version: the second gets 409 and changes nothing (database test) — c64c0cd
- [x] 3.6 The publication rule and the structure lock hold for each listed problem code, and the seeded quiz can be unpublished and published again (database test) — c64c0cd
- [x] 3.7 Existing content validator tests pass without changes to their expectations — c64c0cd
- [x] 3.8 A 100-question quiz with Polish text at the field limits fits in the admin body limit — c64c0cd

#### Manual

- [x] 3.9 PR 1 is reviewed, merged and deployed, and the public site works as before — c64c0cd
- [x] 3.10 The future admin resets their password, and the production role is then granted by user id with the workflow — c64c0cd
- [x] 3.11 `GET /api/admin/quizzes` in production returns the quiz list for the admin and 403 for a normal account — c64c0cd

### Phase 4: Quiz list and editor

#### Automated

- [x] 4.1 App and API tests pass: `npm test` — 64692fd
- [x] 4.2 The production build passes within the bundle budgets, and the admin code is in separate lazy chunks: `npm run build` — 64692fd
- [x] 4.3 Specs cover access states, mapping of server errors to fields, `removedQuestionIds`, the published-quiz lock, and a form that survives 401 and 409 — 64692fd
- [x] 4.4 No browser storage writes in the editor (`watchStorageWrites`) — 64692fd

#### Manual

- [x] 4.5 Creating a draft with 8 questions, reordering them and editing them again works, and the draft is not visible on the public list — 64692fd
- [x] 4.6 Editing text, weight and order of a local copy of the current quiz keeps all stances in the result view — 64692fd
- [x] 4.7 After the session ends, logging in again in another tab lets the open form be saved — 64692fd
- [x] 4.8 The editor works with the keyboard only, at mobile width, and in light and dark mode — 64692fd

### Phase 5: Publishing and preview

#### Automated

- [x] 5.1 App and API tests pass: `npm test` — 30f9057
- [x] 5.2 Specs cover each problem code, the disabled publish button, the two-step unpublish and the "only published quiz" warning — 30f9057
- [x] 5.3 The preview requests only the admin endpoint and renders no weights or stances — 30f9057

#### Manual

- [x] 5.4 On a local copy, unpublishing the current quiz hides it from the list and from its direct link, and publishing brings it back with the same result for the same answers — 30f9057
- [x] 5.5 A new draft without stances shows readable reasons why it cannot be published — 30f9057
- [x] 5.6 The preview reads correctly on desktop and mobile width — 30f9057

### Phase 6: Texts and documentation

#### Automated

- [x] 6.1 App and API tests pass: `npm test` — 65896d1
- [x] 6.2 The deploy guard fails while `LEGAL_REVIEWED` is `false`: `node scripts/check-go-live.mjs` — 65896d1

#### Manual

- [x] 6.3 The owner reads the privacy policy sentence and sets `LEGAL_REVIEWED` back to `true` — 65896d1
- [x] 6.4 PR 2 is merged and deployed, and the admin makes one small edit in production and sees it on the public quiz — 65896d1
