---
date: 2027-01-02T10:16:18+01:00
researcher: Claude Code (Opus 5.6), for Dawid Wozniak
git_commit: 702a4ac802e8a55527b74bb74ac173a8b552a56b
branch: main
repository: demokratia-pl-quiz
topic: 'S-06: admin adds and edits party stances, and adds new parties'
tags: [research, codebase, admin-panel, positions, parties, quiz-rules]
status: complete
last_updated: 2027-01-02
last_updated_by: Claude Code (Opus 5.6)
---

# Research: S-06, admin adds and edits party stances, and adds new parties

Metadata is in the frontmatter. Findings describe that commit; nothing was built or run, and the production database was not checked.

## Research Question

What do the code and earlier decisions already settle for S-06 (FR-010): an admin adds and changes a party's stance on a question, with source, date and justification, and adds a new party (`context/foundation/roadmap.md:180-192`)? Where does it attach, and what must the owner still decide?

## Summary

- **The basic version needs no schema change.** `positions` already has stance, justification and source, one row per question and party (`api/migrations/0006_create_positions.sql`), and `parties` has a unique name (`0003_create_parties.sql`). The public result already shows all of it (`src/app/quiz-run/quiz-run.html:50-80`).
- **What is missing is the admin path.** The panel API returns only `stanceCount` per question (`api/admin-quiz-store.js:86`), and parties can only be listed (`api/admin-routes.js:24`).
- **The majority rule exists, but only for JSON content.** `deriveStance` needs more than half of the whole club (`api/content.js:31-38`). The panel cannot use it unless the admin enters vote counts.
- **Vote counts and basis are not in the database.** Keeping them needs a migration and reverses an S-02 scope decision.
- **Live edits need one new server check.** Removing a stance can break the publication rule of a published quiz. Today only the publish step checks that rule (`api/admin-quiz-store.js:230`).
- **Recommended shape:** save the stances of one question at a time through their own endpoint, under the existing quiz lock and version.
- **Four owner decisions remain**, listed under Open Questions.

## Detailed Findings

### 1. Data model

- `positions`: primary key `(question_id, party_id)`; `stance ENUM('za','przeciw','wstrzymuje') NOT NULL`; `justification TEXT NULL`; `source_label VARCHAR(255) NOT NULL`; `source_url VARCHAR(500) NULL`; `source_date DATE NOT NULL`.
- No stance means no row. Scoring skips a party on a question without a row (`api/scoring.js:67`).
- Both foreign keys of `positions`, and both of `quiz_parties`, cascade. Deleting a party would delete its stances and links in every quiz.
- The schema is looser than the content rules: JSON content requires a justification of at most 1000 characters (`api/content.js:178-181`), while the column is nullable.
- The next free migration number is 0016.

### 2. Rules that can be reused

| Rule                            | Where                                                       | State for S-06                                                      |
| ------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| Source label, URL, date         | `checkText`, `checkUrl`, `checkDate` in `api/quiz-rules.js` | Ready; already used by the panel                                    |
| Publication rule                | `publishProblems` in `api/quiz-rules.js`                    | Ready; takes stances as input                                       |
| Stance values                   | `STANCES` in `api/scoring.js:7`                             | Ready                                                               |
| Majority rule                   | `deriveStance` in `api/content.js:33`                       | In the JSON module; belongs in `quiz-rules.js` if the panel uses it |
| Justification, at most 1000     | literal in `api/content.js:179`                             | Not in `LIMITS`; move it                                            |
| Party name, at most 120, unique | literal and `nameKey` in `api/content.js:29,116`            | Not in `LIMITS`; move it                                            |

`nameKey` only approximates the database's own comparison (`api/content.js:28`). The unique key `uq_parties_name` decides, so creating a party must also turn a duplicate-key error into a correctable answer. Today any thrown error becomes `503 unavailable` (`api/admin-routes.js:95-99`).

### 3. Majority rule and the real content

- The rule is more than 50% of the whole club, with absent members counting against it. It was decided with the user in S-02 (`context/archive/2026-11-21-result-position-justification/plan.md:30`). The PRD says only "większość klubu" and describes an even split as no stance.
- The live quiz's JSON file has 20 questions, 8 parties and 141 positions. All 141 have basis `vote` and vote counts. 138 have a stance and 3 are `brak`, which get no row.
- Counting against votes cast instead would give a stance in exactly those 3 cases:

| Question | Club         | Club size | Za / przeciw / wstrzymuje | Whole club (the rule) | Votes cast |
| -------- | ------------ | --------- | ------------------------- | --------------------- | ---------- |
| 102      | PiS          | 191       | 0 / 82 / 0                | none                  | przeciw    |
| 103      | PiS          | 191       | 3 / 5 / 11                | none                  | wstrzymuje |
| 114      | Konfederacja | 16        | 0 / 8 / 5                 | none                  | przeciw    |

- An admin who picks a stance by eye could therefore record "przeciw" where the rule gives none. That is the main neutrality risk of entering only a finished stance.
- In all 141 positions the source date and URL equal the question's. Prefilling the source from the question would save most of the typing for vote-based stances.
- No declaration-based stance exists in this file, so S-06 would be the first use of that path.

### 4. Admin API

- Checks run in a fixed order: route, same origin, login, role, `X-Quiz-User`, then body (`api/admin-routes.js:62-92`). A new entry in `ROUTES` inherits them, but a route passes only one id (`:35`); a path with quiz and question ids needs a small extension.
- Writes use POST only. `POST /api/admin/parties` is currently asserted to be 404 (`api/test/admin-routes.test.js:187`).
- `lockQuiz` locks the quiz row and compares `version` (`api/admin-quiz-store.js:147-154`); each successful save increases it.
- Saving a quiz never touches the stances of questions it keeps. The store header forbids `REPLACE`, `ON DUPLICATE KEY UPDATE` and delete-and-reinsert in this file (`:9-11`). The reason is protecting stances when questions are saved; stance writes should still use explicit inserts, updates and named removals.
- Unchecking a party keeps its stances (`:206`), and `stanceCount` includes them (`:85`). If the party is checked again, the old stances count again without any notice.
- One request may be at most 512 KiB, sized for questions only (`api/admin-config.js`). At the field limits, 100 questions × 8 parties × 1000 characters of justification is at least 800,000 bytes, so stances at those limits do not fit in the quiz save.

### 5. Published quizzes

- In a published quiz, text, sources, weights and order can change; questions and parties cannot (`api/admin-quiz-store.js:184`, PRD "Publikacja quizu"). Stances are not mentioned in that rule or in the S-05 plan.
- Changing a stance, justification or source keeps the publication rule true. Removing one breaks it when it is the last stance of a question or of a party. The check must run inside the same transaction.
- Result computation reads all stances in a single query (`api/quiz-data.js:106-111`), so one result cannot mix stances from before and after one committed save. Names and weights come from separate queries and can differ for that request, which S-05 accepted.
- Saved results are snapshots with copied party names and percents (`api/migrations/0012_create_saved_results.sql`, `api/results-service.js:97-106`). Later stance edits do not change them.

### 6. Front end

- The editor form has flat question fields (`src/app/admin/quiz-editor/quiz-form.ts:83-93`). Nested stances would need changes in three places: server errors map only five question fields (`:130-136`, `:162-167`), `revalidate` clears server errors only on direct controls (`:170-182`), and an unmapped error marks no field (`quiz-editor.ts:293-297`).
- A new question has no id until it is saved, and saving builds a new form (`quiz-editor.ts:283`, `:316-324`). Stances saved separately therefore need a saved question. The publish panel already shows "Najpierw zapisz zmiany." for this situation (`publish-panel.html:24`).
- If stances are saved separately, an open editor must receive the new `version`, or its next save gets `quiz_changed`. `publishingChanged` does this for publishing (`quiz-editor.ts:242-250`).
- Party checkboxes match parties by index (`quiz-form.ts:100-104`, `:116`), and parties load only with the page. Adding a party in the editor must extend both lists together.
- Reusable: `ANSWER_LABELS`, `fieldMessage`, `unsavedChangesGuard`, and the dd/mm/yyyy date handling. The form validators are private to `quiz-form.ts`. Source fields have no shared component, and textarea styles are local to the editor.
- The preview leaves out weights and stances on purpose (`quiz-preview.ts:14-17`), and a test enforces it (`quiz-preview.spec.ts:76`). Reviewing stances needs another view or a changed decision.

### 7. Texts and documents that become wrong

- `src/app/admin/quiz-editor/publish-panel.html:17-22` and `publish-panel.ts:53-56`: the hint that stances cannot be added yet, pinned by `quiz-editor.spec.ts:434-442`.
- `quiz-editor.html:142-143` and `:236` show the stored stance count; check them if stances become editable on the same screen.
- `content/README.md:3`, `api/README.md` ("Not possible here") and the project `CLAUDE.md` say S-06 is missing.

## Code References

- `api/admin-quiz-store.js:52-90` - the quiz as the panel reads it; no stance content
- `api/admin-quiz-store.js:147-221` - lock, version and save
- `api/admin-service.js:33-89` - body shape, trimming and error paths to copy
- `api/content.js:33-38` - majority rule
- `api/content.js:166-239` - full stance validation for JSON content
- `api/quiz-data.js:66-119` - stances as the public result uses them
- `src/app/admin/quiz-editor/quiz-form.ts:83-182` - form model and error mapping

## Architecture Insights

**Recommendation: a separate save for the stances of one question**, for example `POST /api/admin/quizzes/:id/questions/:questionId/positions`, sending `version`, the stances and the explicitly removed parties. It would lock the quiz, check the version, write, verify the publication rule if the quiz is published, and return the updated quiz.

|                          | Stances per question (recommended) | Stances inside the quiz save                    |
| ------------------------ | ---------------------------------- | ----------------------------------------------- |
| Request size             | Small                              | Can exceed 512 KiB                              |
| Editor form              | Unchanged                          | Error mapping and `revalidate` must be reworked |
| New question             | Must be saved first                | Works at once                                   |
| Open editor              | Must receive the new version       | No extra step                                   |
| Risk to existing stances | Limited to one question            | Every quiz save carries every stance            |

Each save counts towards the limit of 120 writes per admin per hour (`api/admin-config.js`); 20 questions need about 20 saves.

## Historical Context (from prior changes)

- `context/archive/2027-01-01-admin-quiz-management/plan.md:43` - hands stances and new parties to S-06. Supported: the code has neither.
- Same plan, `:45-47` - no quiz deletion, no record of who changed what, no confirmation when question text changes. All still current.
- `context/archive/2026-11-21-result-position-justification/plan.md:36` - "Vote counts stay in the JSON file only". Supported by the schema.
- Same change, `reviews/impl-review.md:79-96` - the explanation of a `brak` position is not shown to users. The owner accepted this on 2026-11-22.
- Same plan, `:31` - stances are ordered by party id, never by score. Supported by `api/quiz-data.js:87`.
- Same plan, `:46` - corrections by deleting and re-inserting rows. Contradicted now: `content/README.md:27-29` sends corrections to the panel.
- `context/foundation/lessons.md` - when a migration is added, remind the user how to test it locally in PowerShell.
- Migrations run before the new code is deployed and are not rolled back, so a new column must work with the previous code (`.github/workflows/deploy-vhpl.yml:22-26`, `:158-160`).

## Related Research

- `context/archive/2027-01-01-admin-quiz-management/research.md`
- `context/archive/2026-11-11-s-01/research.md`

## Open Questions

All four are for the owner. Recommendations are proposals, not decisions.

1. **Does the admin enter a finished stance or vote counts?** Recommended: for a vote, enter club size and counts and let the server derive the stance with the existing rule; for a declaration, choose the stance. This prevents the 3 mistakes shown in section 3.
2. **Are basis and counts stored?** Recommended if counts are entered: yes, in nullable columns (migration 0016), so a stance can be checked and edited later. Existing rows would have no structured counts unless they are backfilled from the JSON. It reverses S-02's "no schema change". Storing the explanation for no stance is a further step, because no row means no stance today.
3. **What may change in a published quiz?** Recommended: add and edit stances freely; refuse a removal that breaks the publication rule. New parties can be created at any time, but joining a published quiz still requires unpublishing.
4. **What makes a declaration acceptable as a source?** PRD Open Question 1. The roadmap disagrees with itself: the S-06 entry says it does not block (`roadmap.md:189`), the general list says it does (`:235`). Code can require a source, date and justification, but not judge them. The plan needs at least a short rule to show beside the field, or S-06 can start with votes only.

Smaller choices for the plan: whether a party can be renamed (a new name appears in every quiz; saved results keep the old one); party deletion is best left out because it cascades. No written rule says whether to use club or party names.

Not checked: the live database, and how MariaDB compares Polish letters such as "ł" in party names.
