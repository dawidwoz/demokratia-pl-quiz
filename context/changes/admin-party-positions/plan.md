# Admin Party Positions (S-06) Implementation Plan

## Overview

An admin can add, change and remove a party's stance on each question of a quiz, with justification, source and date, and can add and rename parties (FR-010). After this change a quiz made in the panel can be published without a hand-written migration.

The admin picks the finished stance. There are no vote counts, no majority check and no schema change (owner's decision, 2027-01-02).

## Current State Analysis

- `positions` already stores everything needed, one row per question and party, and a missing row means no stance (`api/migrations/0006_create_positions.sql`, `api/scoring.js:67`).
- The public result already shows stance, justification, source and date (`src/app/quiz-run/quiz-run.html:50-80`).
- The panel API returns only `stanceCount` per question and the publication `problems` (`api/admin-quiz-store.js:52-90`). Parties can only be listed (`api/admin-routes.js:24`).
- The publication rule is checked only when publishing (`api/admin-quiz-store.js:230`). Removing stances in a live quiz would bypass it.
- The quiz editor's form assumes flat question fields, so it cannot hold stances without rework (`src/app/admin/quiz-editor/quiz-form.ts:130-182`).

## Desired End State

- `/admin/quizy/:id/stanowiska` lists the quiz's questions, each with a count such as "Stanowiska: 6 z 8". Opening a question shows every party of the quiz with its stance, or "Brak stanowiska".
- One save stores all stances of one question or nothing. An outdated page is refused with `quiz_changed`.
- In a published quiz stances can be added, changed and removed. A save that would leave a question or a party without any stance is refused, and the quiz stays as it was.
- `/admin/partie` lists all parties; the admin can add and rename them.
- A new party, a new quiz and its stances can all be entered in the panel, and the quiz can then be published and taken.

### Key Discoveries:

- `lockQuiz` and the `version` column already prevent lost updates (`api/admin-quiz-store.js:147-154`); stance saves use the same pair.
- `db.transaction` commits whenever its function returns, also with a refusal (`api/db.js`, `transaction`). So every check must come before the first write, as the store's header already demands.
- Stances of a party that is no longer in the quiz stay in the database (`api/admin-quiz-store.js:206`). They must not be shown, changed or deleted here.
- A duplicate name surfaces as `ER_DUP_ENTRY`; `api/auth-store.js:37` shows the pattern for handling it.
- `POST /api/admin/parties` is asserted to be 404 today (`api/test/admin-routes.test.js:187`).

## What We're NOT Doing

- Entering or storing vote counts or the basis (vote or declaration), checking the majority rule, or changing the schema.
- Telling "no stance on purpose" apart from "not filled in yet". Both are a missing row; the count per question is the only aid.
- Showing voters why a club has no stance.
- Deleting parties: it would delete their stances in every quiz.
- Changing which parties a published quiz has. That still needs unpublishing.
- Editing stances inside the quiz editor, or showing them in the preview.
- Recording who changed what, autosaving, or AI-drafted justifications.
- Updating `content/quizzes/*.json`. The database is the source of truth.

## Implementation Approach

The server owns the rules, as in S-05. Stances get their own read and a save per question, so the quiz save and its payload stay unchanged. Both new writes go through the existing route checks (same origin, login, role, `X-Quiz-User`) and the existing write limit.

## Critical Implementation Details

- **State sequencing:** for a published quiz, work out the stances as they would be after the save, run `publishProblems` on them, and only then write. Checking after the write would commit a broken quiz, because returning a refusal does not roll back.
- **Error paths:** the request holds only parties that have a stance, so `positions.2.source.url` is an index into the sent list, not into the parties on screen. The form must remember which party each sent entry belongs to.

## Phase 1: API for stances and parties

### Overview

Endpoints, shared rules and tests. Nothing visible changes.

### Changes Required:

#### 1. Shared rules

**Files**: `api/quiz-rules.js`, `api/content.js`

**Intent**: Move the justification and party-name limits next to the other limits, so JSON content and the panel use one set.

**Contract**: `LIMITS` gains `justification: 1000` and `partyName: 120`; `content.js` uses them instead of literals, with unchanged messages.

#### 2. Store

**File**: `api/admin-quiz-store.js`

**Intent**: Read all stances of a quiz in one snapshot, save those of one question, and add and rename parties.

**Contract**:

- `getPositions(quizId)` returns `null` or `{ quiz, parties, positions }`. `quiz` is the existing `readQuiz` shape. `parties` are the quiz's parties as `{ id, name }`, ordered by id. `positions` are `{ questionId, partyId, stance, justification, source: { label, url, date } }`, only for parties of the quiz.
- `savePositions(quizId, questionId, { version, positions, removedPartyIds })` runs in one transaction: lock the quiz and compare the version; check; write; increase `version` and `updated_at`; return `{ status: 'ok', ...same shape as getPositions }`.
- Refusals: `not_found`, `quiz_changed`, `invalid_request`, and `last_stance` with `problems`.
- `invalid_request` covers: a question or party outside the quiz; a party both sent and removed; a removed party without a stored stance; and a stored stance of a quiz party that is neither sent nor removed. The last one mirrors `removedQuestionIds`: a faulty form cannot delete stances silently.
- Writes are plain `UPDATE`, `INSERT` and `DELETE` of the named rows. No `REPLACE`, no `ON DUPLICATE KEY UPDATE`, no delete-and-reinsert.
- `createParty(name)` and `renameParty(id, name)` return `{ status: 'ok', party }`, `{ status: 'duplicate' }` on `ER_DUP_ENTRY`, or `{ status: 'not_found' }` for an unknown id. Saving the current name again succeeds.

#### 3. Service and routes

**Files**: `api/admin-service.js`, `api/admin-routes.js`

**Intent**: Validate and normalise input with the existing checks and expose the new operations.

**Contract**:

| Method and path                                               | Body                                                                                    | Success                            |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------- |
| `GET /api/admin/quizzes/:id/positions`                        | -                                                                                       | `200 { quiz, parties, positions }` |
| `POST /api/admin/quizzes/:id/questions/:questionId/positions` | `{ version, positions: [{ partyId, stance, justification, source }], removedPartyIds }` | `200`, same shape                  |
| `POST /api/admin/parties`                                     | `{ name }`                                                                              | `201 { party }`                    |
| `POST /api/admin/parties/:id`                                 | `{ name }`                                                                              | `200 { party }`                    |

- `findRoute` also passes the second id of a path as `questionId`. Ids keep the existing pattern of at most 9 digits.
- Wrong shape, an unknown stance value or a repeated party is `400 invalid_request`.
- Values the admin can correct are `422 invalid_quiz` with paths such as `positions.2.justification` or `positions.2.source.url`. Justification, source label and date are required; the date may not be in the future; the URL is optional.
- `422 last_stance` carries `problems`.
- Party names: `422 invalid_party` with `errors: [{ path: 'name', reason }]`, where the reason is `required`, `too_long` or `duplicate`.

#### 4. Tests

**Files**: `api/test/admin-routes.test.js`, `api/test/admin-quiz-store.db.test.js`, `api/test/quiz-rules.test.js`, `api/test/content.test.js`

**Intent**: Cover the access rules, validation and real SQL behaviour of each new operation.

**Contract**: The new routes join the `ROUTES` list that checks anonymous and ordinary users, and the 404 assertion for `POST /api/admin/parties` is replaced. Database tests cover at least:

- adding, changing and removing stances in one save, with other questions untouched;
- each `invalid_request` case leaves everything unchanged;
- two saves with the same version: one succeeds, one gets `quiz_changed`;
- in a published quiz, removing the last stance of a question, and of a party, is refused and nothing changes, while the same save succeeds in a draft;
- a stance of a party outside the quiz is not returned and survives a save;
- a duplicate party name, also one that differs only in letter case, and renaming to the current name.

Tests that create parties must delete them, because the scratch database is shared between test files.

### Success Criteria:

#### Automated Verification:

- All tests pass: `npm test`
- Database tests pass locally against a scratch database or in CI: `npm --prefix api run test:db`
- The real quiz file still validates: `node api/scripts/build-content-migration.js check content/quizzes/sejm-x-kadencja.json`

#### Manual Verification:

- The live-quiz flow still works locally: open the quiz, answer, see the result with stances

**Implementation Note**: After completing this phase and all automated verification passes, pause for the owner's confirmation before the next phase.

---

## Phase 2: "Stanowiska partii" page

### Overview

The admin edits the stances of a quiz, one question at a time.

### Changes Required:

#### 1. Shared form helpers

**Files**: `src/app/admin/form-fields.ts` (new), `src/app/admin/quiz-editor/quiz-form.ts`, `src/styles.scss`, `src/app/admin/quiz-editor/quiz-editor.scss`

**Intent**: Let both forms use the same validators, date conversion and server-error handling, and the same textarea and select styles.

**Contract**: Move `text`, `url`, `date`, `toShownDate`, `toIsoDate`, `field` and the server-error validators out of `quiz-form.ts` without changing behaviour. The textarea and select rules move into the global `.field` block. Existing editor tests pass unchanged.

#### 2. API client, types and messages

**Files**: `src/app/admin/admin-api.ts`, `src/app/admin/admin.models.ts`, `src/app/admin/admin-messages.ts`

**Intent**: Add the two stance calls and their messages.

**Contract**: `LIMITS` gains `justification: 1000`. A new save message covers `last_stance` and follows the existing wording rule (says that the changes are still in the form). The problems of a `last_stance` answer are shown with `problemMessage`.

#### 3. The page

**Files**: `src/app/admin/quiz-stances/` (new: component, template, styles, form, spec), `src/app/app.routes.ts`

**Intent**: Show the questions with their counts and edit all stances of one question together.

**Contract**:

- Route `admin/quizy/:id/stanowiska`, lazy, with `unsavedChangesGuard` and the title "Stanowiska partii – panel admina | Z kim mi po drodze". Access states, loading and errors work as in `quiz-preview.ts`.
- Each question shows its number, text and "Stanowiska: k z n", where n is the number of parties in the quiz and k how many of them have a stance. The question's source is shown when it is open.
- One question is open at a time. Opening another, or closing this one, with unsaved changes asks the same question as the guard.
- Every party of the quiz appears in id order and looks the same. Stance is a select: Brak stanowiska, Za, Przeciw, Wstrzymuję się (reuse `ANSWER_LABELS`).
- Choosing a stance shows justification, source, source address and source date. For a party without a stored stance the three source fields start with the question's values. With "Brak stanowiska" the fields are hidden and not validated.
- Setting a stored stance to "Brak stanowiska" shows that saving will delete its justification and source.
- A published quiz shows the note that saved changes are visible at once.
- After a save the count and the form come from the response, and the new version is used for the next save.
- Save errors offer the same remedies as the editor: log in again in a new tab, or discard and reload. Invalid fields are marked, and focus moves to the first one.
- A quiz without parties or without questions says so and links to the editor.

Hint shown once above the parties of the open question:

> Z głosowania: wpisz opcję, którą poparła ponad połowa całego klubu; nieobecni też się liczą. Jeśli żadna nie ma ponad połowy, wybierz „Brak stanowiska”. Z deklaracji: tylko wyraźna wypowiedź partii w tej sprawie, z linkiem do źródła. Ta sama zasada dotyczy każdej partii.

#### 4. Links and outdated texts

**Files**: `src/app/admin/quiz-editor/publish-panel.html`, `publish-panel.ts`, `quiz-editor.spec.ts`

**Intent**: Lead from the editor to the new page and remove the claim that stances cannot be added.

**Contract**: The panel links to the page next to the preview link. `stances-hint` still appears only when stances are missing, and now points to the page.

### Success Criteria:

#### Automated Verification:

- All tests pass: `npm test`
- The app builds: `npm run build`
- Changed files are formatted: `npx prettier --check --end-of-line auto src/app/admin src/styles.scss`

#### Manual Verification:

- In the live quiz locally, a changed justification appears in the result after saving
- Removing the last stance of a question in a published quiz is refused with a clear message, and the form keeps the changes
- The page is usable with the keyboard alone, and focus lands on the first invalid field
- The page looks right in the light and dark theme, on a desktop and at 390px, and no party stands out
- The quiz editor's text areas and weight select look the same as before

**Implementation Note**: After completing this phase and all automated verification passes, pause for the owner's confirmation before the next phase.

---

## Phase 3: "Partie" page and documents

### Overview

The admin manages parties, the documents match the product, and the whole path is checked.

### Changes Required:

#### 1. Parties page

**Files**: `src/app/admin/party-list/` (new: component, template, styles, spec), `src/app/admin/admin-api.ts`, `admin.models.ts`, `admin-messages.ts`, `src/app/app.routes.ts`, `src/app/admin/quiz-admin-list/quiz-admin-list.html`

**Intent**: List all parties and add or rename one.

**Contract**:

- Route `admin/partie`, lazy, with `unsavedChangesGuard` and the title "Partie – panel admina | Z kim mi po drodze". It is linked from the quiz list and links back.
- Parties are listed by id. A form adds a party; each row can switch to renaming, one row at a time.
- The rename form says that the new name appears at once in every quiz and that saved results keep the old one.
- `LIMITS` gains `partyName: 120`. `readFieldErrors` also accepts `invalid_party`, and `fieldMessage` gains a text for `duplicate`.
- There is no delete button.

#### 2. Documents

**Files**: `context/foundation/prd.md`, `context/foundation/roadmap.md`, `api/README.md`, `content/README.md`, `CLAUDE.md`

**Intent**: Record the decisions and remove statements that S-06 makes untrue.

**Contract**:

- PRD, Business Logic: in a published quiz stances can be added, changed and removed, except the last one of a question or a party; the admin enters the finished stance, and the panel reminds of the rule without checking it; a vote-based stance needs more than half of the whole club (decided in S-02); parties can be added and renamed, not deleted. Open Question 1 is resolved: only an explicit statement by the party, with a link.
- Roadmap: the same answer for Open Question 1, and both unknowns of S-06 resolved.
- `api/README.md`: the new endpoints and error codes; "Not possible here" no longer mentions stances.
- `content/README.md` and `CLAUDE.md`: stances and parties are edited in the panel. `CLAUDE.md` names the new pages.

### Success Criteria:

#### Automated Verification:

- All tests pass: `npm test`
- The app builds: `npm run build`
- Changed files are formatted: `npx prettier --check --end-of-line auto src/app/admin api/README.md content/README.md`

#### Manual Verification:

- Using only the panel: add a party, create a quiz with 8 questions and that party, enter stances, publish it, take it and see the result
- Adding a party whose name already exists shows a message at the field
- A renamed party has the new name in the quiz, while an already saved result keeps the old name
- The owner has read and accepted the new PRD wording

**Implementation Note**: The production deploy is manual and is the owner's step. There is no migration to run.

---

## Testing Strategy

### Unit Tests:

- Service: required fields, limits, future date, unknown stance, repeated party, and the path of each error
- Stances form: prefilled source, hidden fields not validated, removed parties listed, and a server error placed on the right party when an earlier party has no stance
- Pages: access states, unsaved-changes question, each refusal, and no browser-storage writes (`watchStorageWrites`)

### Integration Tests:

- Real SQL in `api/test/admin-quiz-store.db.test.js`, as listed in Phase 1; CI runs them on MariaDB

### Manual Testing Steps:

1. Open the live quiz's stances, change one justification, save, and check it in the result.
2. Open the same quiz in two tabs, save in both, and check that the second is refused and keeps its changes.
3. Try to remove the last stance of a question in a published quiz.
4. Go through the full path from a new party to a published quiz.

## Performance Considerations

Stances load in one request per quiz; the live quiz has 138. The write limit of 120 per admin per hour also covers stance saves, one per question, which is enough for a quiz of about 100 questions.

## Migration Notes

No migration. Rolling back to the previous version leaves all entered data valid and visible in results; only the editing pages disappear.

## References

- Related research: `context/changes/admin-party-positions/research.md`
- Similar implementation: `api/admin-quiz-store.js:157-221`, `src/app/admin/quiz-editor/quiz-editor.ts:252-307`
- Majority rule: `content/README.md:79-91`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: API for stances and parties

#### Automated

- [x] 1.1 All tests pass: `npm test` — 81dfd7a
- [x] 1.2 Database tests pass locally against a scratch database or in CI: `npm --prefix api run test:db` — 81dfd7a
- [x] 1.3 The real quiz file still validates: `node api/scripts/build-content-migration.js check content/quizzes/sejm-x-kadencja.json` — 81dfd7a

#### Manual

- [x] 1.4 The live-quiz flow still works locally: open the quiz, answer, see the result with stances — 81dfd7a

### Phase 2: "Stanowiska partii" page

#### Automated

- [x] 2.1 All tests pass: `npm test` — 3060ed1
- [x] 2.2 The app builds: `npm run build` — 3060ed1
- [x] 2.3 Changed files are formatted: `npx prettier --check --end-of-line auto src/app/admin src/styles.scss` — 3060ed1

#### Manual

- [x] 2.4 In the live quiz locally, a changed justification appears in the result after saving — 3060ed1
- [x] 2.5 Removing the last stance of a question in a published quiz is refused with a clear message, and the form keeps the changes — 3060ed1
- [x] 2.6 The page is usable with the keyboard alone, and focus lands on the first invalid field — 3060ed1
- [x] 2.7 The page looks right in the light and dark theme, on a desktop and at 390px, and no party stands out — 3060ed1
- [x] 2.8 The quiz editor's text areas and weight select look the same as before — 3060ed1

### Phase 3: "Partie" page and documents

#### Automated

- [x] 3.1 All tests pass: `npm test` — 743bd1d
- [x] 3.2 The app builds: `npm run build` — 743bd1d
- [x] 3.3 Changed files are formatted: `npx prettier --check --end-of-line auto src/app/admin api/README.md content/README.md` — 743bd1d

#### Manual

- [x] 3.4 Using only the panel: add a party, create a quiz with 8 questions and that party, enter stances, publish it, take it and see the result — 743bd1d
- [x] 3.5 Adding a party whose name already exists shows a message at the field — 743bd1d
- [x] 3.6 A renamed party has the new name in the quiz, while an already saved result keeps the old name — 743bd1d
- [x] 3.7 The owner has read and accepted the new PRD wording — 743bd1d
