# Admin quiz management (S-05) — Plan Brief

> Full plan: `context/changes/admin-quiz-management/plan.md`
> Research: `context/changes/admin-quiz-management/research.md`

## What & Why

An admin can create and change a quiz in the app: title, description, parties, and questions with source and weight (PRD FR-009, roadmap S-05). Today each content change needs a hand-made migration and a deploy.

## Starting Point

Accounts and sessions exist, but there is no admin role. A quiz is public as soon as it has one question. The current quiz (20 questions, 8 parties) came in through a migration.

## Desired End State

An admin opens `/admin/quizy`, edits a quiz on one page, previews its questions, and publishes or unpublishes it. Visitors see published quizzes only. Editing never deletes party stances unless the admin removes their question.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| First admin | Script by user id, run from a manual GitHub workflow | No database password to type, and each use stays in the run history | Research / Plan |
| Role management | Script only, not in the panel | Keeps the slice small | Research |
| New quiz | Hidden draft until published | Stances arrive only in S-06 | Research |
| Publication rule | 8+ questions, 2+ parties, each question and each party has at least one stance | No empty questions or parties without data; the current quiz passes | Plan |
| Parties | Choose from existing ones | New parties and stances belong to S-06 | Plan |
| Published quiz | Text, source, weight and order can change; questions and parties cannot | It always keeps meeting the publication rule | Plan |
| Changed question text | Warning only | Owner prefers quick fixes over a confirmation | Plan |
| Editor | One page, one save | All or nothing, so no half-changed quiz | Plan |
| Preview | Read-only question list in the panel | Proofreading without exposing drafts publicly | Plan |
| Weights | Default 2; 1 or 3 only for the effect on citizens, never because of party stances | Answers the neutrality question; matches today's content | Plan |
| Concurrent edits | Version number, second save refused | No silent overwrites | Research |
| Deleting quizzes | Not possible, only unpublishing | FR-009 covers add and modify | Research |
| Database tests | Also in CI, on MariaDB | Proves that saving keeps stances | Plan |
| Privacy policy | One sentence about the role, same version | The text matches the stored data | Plan |
| Delivery | Two PRs: phases 1-3, then 4-6 | Access rules are reviewed before the interface | Plan |

## Scope

**In scope:** admin role and script, draft and published state, admin API, list, editor, preview, CI database tests, texts.

**Out of scope:** stances and new parties (S-06), role management in the panel, deleting quizzes, change history by author, autosave.

## Architecture / Approach

A new `/api/admin/` module follows the `/api/results` pattern: routes, service, store. The role is read with each session lookup. A save runs in one transaction that locks the quiz, checks the version, updates questions by id and removes only those listed as removed. The panel is loaded separately, so quiz takers do not download it.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Database and CI | Role, published state, version; drafts hidden; database tests in CI | A reader that forgets to hide drafts |
| 2. Admin role | Role in the session, script, workflow | Locking out the last admin |
| 3. Admin API | All operations with rules on the server | Deleting stances while saving |
| 4. List and editor | Creating and editing in the panel | Losing unsaved work |
| 5. Publishing and preview | Missing items, publish, unpublish, preview | Taking the only quiz offline by mistake |
| 6. Texts and documentation | Privacy policy, PRD, instructions | Deploy blocked until the text is reviewed |

**Prerequisites:** the account email fix (PR 15, merged) is live before the first admin is created; the deploy of PR 1 includes it. A local scratch database for the database tests.
**Estimated effort:** the largest slice after S-01; phases 3 and 4 are the biggest.

## Open Risks & Assumptions

- **Until S-06, no new quiz can be published.** A question added to the current quiz also blocks publishing it again.
- A text change can reverse a question's meaning while the old stances stay. The panel only warns.
- Rolling back to code from before PR 1 would make drafts with questions public.
- Anyone who can run workflows in the repository can grant the role.

## Success Criteria (Summary)

- An admin edits the current quiz, and all stances and saved results stay intact.
- Nobody without the role can read or change drafts.
- Visitors only ever see quizzes that meet the publication rule.
