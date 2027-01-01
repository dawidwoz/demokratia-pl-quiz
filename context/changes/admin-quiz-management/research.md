---
date: 2027-01-01T14:45:15+01:00
researcher: Claude Code
git_commit: 6b769635cd44a6e64f2d3201e59184fa0a1b6945
branch: main
repository: dawidwoz/demokratia-pl-quiz
topic: "S-05: admin adds and modifies a quiz with its questions, sources and weights"
tags: [research, codebase, admin, rbac, quizzes, questions, auth]
status: complete
last_updated: 2027-01-01
last_updated_by: Claude Code
last_updated_note: "Refreshed after PR 15 (account email fix): prerequisite status and auth line references"
---

# Research: S-05 admin quiz management

**Date**: 2027-01-01T14:45:15+01:00
**Researcher**: Claude Code
**Git Commit**: 6b769635cd44a6e64f2d3201e59184fa0a1b6945 (first version: 76b09cb)
**Branch**: main
**Repository**: dawidwoz/demokratia-pl-quiz

Method: source reading at the commit above. No database, production host, browser, build or test suite was used for the findings. Between the first version and this commit, only six account-related files in `api/` changed, so the other findings were not re-examined. Statements marked **[inferred]** follow from the code but were not executed.

## Research Question

`/10x-research admin-quiz-management`. Taken from the roadmap (`context/foundation/roadmap.md:165-177`, FR-009): what does the codebase already provide, and what is missing, for an admin to add and modify a quiz with its questions, question source and weight (1-3)? S-05 is also the first slice with an admin role. Party positions are S-06.

## Summary

1. **Most of the plumbing exists.** Sessions are checked in the database on each `currentUser` call, `db.transaction()` can write a quiz and its questions atomically, and `/api/results` is a complete routes/service/store example to copy.
2. **The admin role does not exist in the schema, API or front end.** `/api/auth/me` and the login response each return only `{id, email}`, built in separate places.
3. **There is no draft state.** A quiz is public once it has one question. Because S-06 comes later, a quiz created in S-05 would be public with no party stances.
4. **Question ids must survive an edit.** Deleting a question cascades to its positions, so saving by "delete all, insert again" would wipe the sourced stances.
5. **Saved results are safe from quiz edits.** They have no foreign key to quiz tables. An earlier warning in the S-04 research does not apply to what was built.
6. **The account fix is merged but not deployed.** It must be live before anyone becomes an admin (see "Account security").
7. **Product decisions are still needed**, mainly the first admin, the scope of granting the role, and drafts (see "Open Questions").

## Detailed Findings

### Role and access control

- `users` has no role column (`api/migrations/0009_create_users.sql:1-10`). The next free migration number is 0013.
- A role must be added at each of these points, because the user object is rebuilt field by field:
  - session query and its return value: `api/auth-store.js:75,81`;
  - `currentUser`, which `/api/auth/me` uses: `api/auth-service.js:245,250`;
  - login, which builds its own object: `api/auth-service.js:224`, fed by `api/auth-store.js:19-26,43-50`;
  - front-end type: `src/app/auth/auth.models.ts:2-5`;
  - `AuthState.user` equality, which compares only id and email (`src/app/auth/auth-state.ts:19-21`). Without a change there, a new role for the same user is ignored by the UI.
- `currentUser` queries the session for each call and has no cache (`api/auth-service.js:234-246`). A role read in the same query is therefore revoked from the next request. **[inferred]** Re-reading the role inside the write transaction would also cover a request already in progress.
- Unverified accounts cannot hold a session: login refuses them (`api/auth-service.js:217`) and the session query filters them (`api/auth-store.js:78`).
- Same-origin protection is opt-in per module. `/api/results` calls `isSameOriginRequest` itself for POST and DELETE (`api/results-routes.js:51-55`); admin routes must do so for every state-changing method.
- Check order to copy (`api/results-routes.js:43-89`): route, same-origin (403), session (401), `X-Quiz-User` mismatch (409 `account_changed`), body. The role check fits after 401 and before the body is read. No "logged in but not allowed" response exists yet; a 403 with its own code would be new.
- A front-end guard is a convenience only. The API must enforce the role.

### Account security (prerequisite)

- **Status on 2027-01-01:** the account email fix is merged to `main` (PR 15, commit `6b76963`) with its CI check green. The latest deploy run is from 2026-12-28 at commit `d2dc422`, so production does not have the fix yet.
- **Before the first admin is created:** deploy the fix, then have the future admin reset their password just before the role is granted. A reset also ends the user's sessions (`api/auth-service.js:274-278`).
- **Granting the role:** use the user id. `findUserByEmail` can return a row whose address differs from the one asked for, so code that looks an account up by email must compare the result, as `findAccount` does (`api/auth-service.js:79-84`, `api/auth-store.js:41-50`).

### First admin

The PRD says admins are appointed by other admins; creating the first one is open (`context/foundation/prd.md`, Open Question 4).

| Option | Assessment |
| --- | --- |
| Script in `api/scripts/`, run on the host | **Recommended.** Testable; can require a verified account and refuse when an admin exists. Needs `DB_*` in the shell or a deploy step: the values set in cPanel are not visible to a non-interactive SSH shell (`.github/workflows/deploy-vhpl.yml:209-211`) |
| One SQL `UPDATE` by user id | Smallest; no new code. Manual, no trace. Use the id, not the email |
| Environment variable with an email | Standing privilege tied to an email; revoking it needs a configuration change |
| Migration naming an email | Puts personal data in git and runs once, even if the account does not exist yet |
| First registered user becomes admin | Reject: anyone could be first on a public site |

Granting the role to others has no endpoint or user search today. If it is in scope, the last admin should not be removable, or the first-admin step is needed again.

### Quiz data model and editing

- **Quiz fields:** title (200 characters), optional description, `is_sample`, `created_at` (`api/migrations/0002_create_quizzes.sql`). There is no status, `updated_at`, version or author.
- **Question fields:** `sort_order`, text (500), weight 1-3 with a CHECK, source label (255), optional URL (500), date (`api/migrations/0005_create_questions.sql:4-12`). The date is nullable in the database, although the content validator requires it (`api/content.js:84`).

Effect of each edit:

| Edit | Live quiz | Saved results |
| --- | --- | --- |
| Question text | Stances stay attached to the question id. **[inferred]** If the meaning changes, they become silently wrong | Unchanged |
| Weight | Used from the next result on (`api/quiz-data.js:93`, `api/scoring.js:66-68`) | Unchanged |
| Order | Display only. `UNIQUE (quiz_id, sort_order)` can collide mid-update (`0005:10`), so move rows through temporary values in one transaction | Unchanged |
| Delete question | Cascades to its positions (`api/migrations/0006_create_positions.sql:10`) | Unchanged |
| Delete quiz | Cascades to questions, positions and party links | Rows survive |
| Rename quiz | New title | Old title kept |

- `saved_results` has one foreign key, to `users` (`api/migrations/0012_create_saved_results.sql:13`). It stores the quiz title and party percents as a snapshot (`api/README.md`, "What is stored").
- **Save pattern:** update existing questions by id, insert new ones, delete removed ones, and check that each submitted question id belongs to that quiz.
- **No parties:** a new quiz has none, and no current endpoint adds them. Without parties the result has an empty party list. The roadmap text of S-05 and S-06 does not say where parties are attached to a quiz.

### Visibility

- `listQuizzes` and `getQuiz` hide a quiz only when it has zero questions (`api/quiz-data.js:14,42`). Scoring has the same rule (`api/quiz-data.js:106`).
- The PRD minimum of 8 questions is enforced only by the content validator (`api/content.js:139`), not by the database or the API.
- A published state must be applied in all three readers: list, quiz and scoring. Saving a result also goes through scoring.
- `is_sample` must not be reused as a draft flag: generated content migrations delete rows where it is 1 (`api/content.js:311`).
- If a published column is added:
  - the existing quiz must be marked as published in the same migration;
  - generated content migrations do not name the column (`api/content.js:313-317`), so its default decides whether their quiz is visible;
  - **[inferred]** rolling back to older code would show drafts, because that code ignores the column and rollback does not undo migrations (`.github/workflows/deploy-vhpl.yml:25`);
  - the deploy smoke check needs at least one visible quiz (`.github/workflows/deploy-vhpl.yml:262-265`).

### Editing while someone takes the quiz

- `POST .../result` validates against the current question ids (`api/validate.js:24-37`). If an answered question was deleted meanwhile, the answer is 400. A changed weight is applied without notice.
- **[inferred]** `getQuiz` and `getScoringData` use separate queries without a transaction (`api/quiz-data.js:26-53,89-112`), so a read during an admin save can mix old and new data.
- Two admins editing the same quiz: the last save wins, because there is no version or `updated_at` to compare.

### API write path

- `db.transaction()` exists, with commit, rollback and no retry (`api/db.js:108-128`). The pool has 3 connections (`api/db.js:11`), so bulk inserts are better than one round trip per question.
- **Request size:** bodies are limited to 16 KiB with no per-route setting (`api/http.js:8,39`). The questions of the current 20-question quiz take about 7.2 KB as compact JSON (text, weight, source). Near-maximum field lengths could exceed the limit, so a whole-quiz save needs a higher limit for admin routes only, or separate question endpoints.
- **Methods:** PUT and PATCH are not used anywhere yet; DELETE is (`api/results-routes.js:20`). Whether the host passes PUT through is not verified.
- **Validation:** rules for text length, URL, date, title and weight exist in `api/content.js:15-35,70-86,99-100,155-158`, but the helpers are private and its messages are in English. Extract them instead of writing a second set.
- **Error details:** no response names an invalid field. Forms with many questions need that, so this is a new contract.
- **Rate limits** are in memory and called per service (`api/rate-limit.js`, `api/results-config.js`), so admin routes get none unless they add one.
- **Logging:** logs hold only short error codes. An admin change leaves no trace today.

### Front end

- **Routes:** all 12 entries, including the redirect, are loaded eagerly, with no guard and no return to the page after login (`src/app/app.routes.ts:15-44`, `src/app/auth/login/login.ts:44`). The admin area can be the first lazy-loaded part. `app.routes.spec.ts:29-33` requires a Polish title on each top-level route.
- **Access on refresh:** the session loads in the background (`src/app/app.config.ts:18-21`), so a guard must wait for `auth.ready()`. The existing alternative is an in-page "log in" notice (`src/app/my-results/my-results.html:15-19`).
- **Reusable:** reactive forms (`src/app/auth/login/login.ts:20-35`), error mapping (`src/app/auth/auth-messages.ts:4-19`), two-step delete (`src/app/my-results/my-results.html:47-79`), the `X-Quiz-User` header (`src/app/results-api.ts:16-18,48-53`), and the card, field, notice and button classes in `src/styles.scss`.
- **Missing:** dynamic question lists, reordering, an unsaved-changes warning, and styles for `select`, `textarea` and radio inputs.
- **Losing work:** sessions end after 30 minutes without API calls (`api/auth-config.js:12-15`). The Moje wyniki pattern clears the page on 401 (`src/app/my-results/my-results.ts:121-124`); an editor must keep the form instead. The privacy policy says nothing is stored in the browser's local storage (`src/app/legal/privacy-policy/privacy-policy.html:113-114`), so drafts cannot be kept there without changing it.
- **Weight is hidden from the public API on purpose** (`api/quiz-data.js:25`), so admin needs its own read endpoint.
- **Overlap with `quiz-szlak-theme`:** both changes may touch `src/styles.scss` and `src/app/app.html`. Keeping admin styles in component files and using the existing CSS variables limits conflicts.

### Content files and the panel

- Applied migrations are recorded and not run again (`api/migrate.js`), so a deploy does not overwrite admin edits by itself.
- The generator deletes only sample quizzes and then inserts with fixed ids (`api/content.js:305-353`). A regenerated correction of quiz 101 would fail on a duplicate id. Two documents say otherwise: `content/README.md:60` and, by implication, `api/README.md:85`.
- After the first admin edit, `content/quizzes/*.json` no longer matches production. The plan should name the database as the source of truth and correct both documents.

### Tests

- API route tests run the real handler over HTTP with in-memory stores (`api/test/results-routes.test.js:26-86`), a good template for 401, 403 and CSRF cases.
- SQL tests run only with `AUTH_DB_TEST=1` (`api/README.md`, "Testing"), and CI does not set it or start a database (`.github/workflows/test.yml`). The role query, cascades and question saving therefore need a manual run on a scratch database.
- Exact `{id, email}` assertions in the auth tests will need updating when the role is added.

### Legal texts

- The privacy policy lists the account data that is processed (`src/app/legal/privacy-policy/privacy-policy.html:25-45`). A role and a change history with the author's id are not on the list.
- If the owner decides the text must change, `LEGAL_REVIEWED` goes back to `false` (`CLAUDE.md`) and the deploy is blocked until the review (`scripts/check-go-live.mjs`). This is the owner's call, not a legal conclusion of this research.

## Code References

- `api/results-routes.js:43-98` - order of checks to copy for admin routes
- `api/db.js:108-128` - transaction helper
- `api/quiz-data.js:9-112` - the three public readers that need a visibility rule
- `api/auth-store.js:73-82` - session query where the role belongs
- `api/content.js:15-35,70-86` - validation rules to extract
- `src/app/auth/auth-state.ts:19-21` - equality that would hide a role change

## Architecture Insights

- New API modules follow routes (HTTP only), service (returns `{status, body}`), store (SQL) and config. They are optional dependencies of `createHandler`; a missing one gives 404 (`api/handler.js:168-173`).
- Public quiz routes do not use the session. Admin endpoints under their own prefix keep it that way.

## Historical Context (from prior changes)

- `context/archive/2026-11-22-account-registration-login/plan.md:33` - S-05 adds the role column. **Supported**: it is still missing.
- `context/archive/2026-11-29-save-quiz-result/research.md:89` - admin edits would delete or change rows a saved result references by foreign key. **Contradicted for the built schema**: migration 0012 has no such key, following `plan-brief.md:28` of the same change.
- `context/archive/2026-11-11-s-01/plan-brief.md:28` - the schema needs no breaking migration for S-05. **Partial**: fields for quiz, question, source and weight exist; role and draft state need additive migrations.
- `context/foundation/lessons.md` - after changing a migration, remind the user how to test it on a local scratch database.

## Related Research

- `context/archive/2026-11-22-account-registration-login/research.md`
- `context/archive/2026-11-29-save-quiz-result/research.md`
- `context/archive/2026-11-11-s-01/research.md`

## Open Questions

Decisions for the owner, with a recommendation:

1. **How is the first admin created?** Recommended: a script run on the host, after the account fix is deployed and the password of that account is reset.
2. **Does S-05 include granting and removing the role in the panel?** The PRD says admins appoint admins, but the S-05 outcome mentions only quizzes. Recommended: leave the panel part out and use the same script, unless a second admin is needed now.
3. **Is there a draft state?** Recommended: yes. New quizzes start hidden, and publishing requires at least 8 questions.
4. **Should publishing also require parties and stances?** Recommended: yes, so a quiz made in S-05 stays hidden until S-06. Who attaches parties, S-05 or S-06, must be settled with this.
5. **Do weights affect neutrality (PRD Open Question 6)?** The same weight applies to each party with a stance on the question (`api/scoring.js:59-72`), but the choice of weights can still favour a party. The roadmap marks this as blocking in one place (`roadmap.md:239`) and not in another (`roadmap.md:175`). Recommended: a short written rule for choosing weights.
6. **What may be changed in a published quiz?** Recommended: allow text and weight edits with a warning when stances exist, and block deleting a question while the quiz is published.
7. **Can an admin delete a quiz?** FR-009 says add and modify. Recommended: no deletion, only unpublishing.
8. **Is a change history needed?** Recommended: at least `updated_at`, which also allows detecting two admins editing at once. An author history may affect the privacy policy.

Not verified: the live database and its data, and PUT support on the host.
