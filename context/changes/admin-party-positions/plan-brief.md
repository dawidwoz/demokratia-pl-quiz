# Admin Party Positions (S-06) — Plan Brief

> Full plan: `context/changes/admin-party-positions/plan.md`
> Research: `context/changes/admin-party-positions/research.md`

## What & Why

An admin will be able to enter and correct party stances, with justification, source and date, and to add and rename parties. Today that needs a hand-written migration and a deploy, and a quiz made in the panel cannot be published at all.

## Starting Point

The database already stores stances, and the public result already shows them. The panel from S-05 edits quizzes and questions but only shows how many stances a question has.

## Desired End State

From the quiz editor the admin opens "Stanowiska partii", picks a question and sets the stance of each party. A page "Partie" manages party names. A complete quiz can go from nothing to published using the panel alone.

## Key Decisions Made

| Decision                    | Choice                                                               | Why (1 sentence)                                                           | Source                |
| --------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------- |
| How a stance is entered     | The admin picks the finished stance                                  | Smallest version; no vote counts, majority check or schema change          | Owner, after research |
| Stances in a published quiz | Add, change and remove, except the last one of a question or a party | Mistakes can be fixed live, and the quiz always meets the publication rule | Plan                  |
| Where stances are edited    | Separate page, one save per question                                 | The quiz form and its request stay unchanged                               | Plan                  |
| Guidance beside the field   | Short fixed rule for votes and declarations                          | The same reminder for every party, and it settles PRD Open Question 1      | Plan                  |
| No stance or not filled in  | Not told apart; a count such as "6 z 8" is shown                     | Needs no database change                                                   | Plan                  |
| Source of a new stance      | Starts as a copy of the question's source                            | All 141 stances in the current quiz file use the question's link and date  | Plan                  |
| Parties                     | Add and rename on their own page, no deleting                        | Deleting would remove the party's stances in every quiz                    | Plan                  |

## Scope

**In scope:**

- Stances page, parties page and their API
- Protection of a published quiz's last stances
- PRD, roadmap, README and CLAUDE.md updates

**Out of scope:**

- Vote counts, majority check, basis, and the reason for no stance
- Deleting parties, change history, AI drafts
- Stances in the quiz editor or the preview

## Architecture / Approach

The page reads all stances of a quiz in one request and saves one question at a time. The server locks the quiz, compares its version, works out the result of the save, checks the publication rule if the quiz is live, and only then writes. Access control, limits and error codes follow S-05.

## Phases at a Glance

| Phase                          | What it delivers                             | Key risk                                                |
| ------------------------------ | -------------------------------------------- | ------------------------------------------------------- |
| 1. API for stances and parties | Endpoints, shared rules, tests               | A check after the write would commit a broken live quiz |
| 2. "Stanowiska partii" page    | Editing per question                         | Moving shared form code could change the quiz editor    |
| 3. "Partie" page and documents | Party names, updated docs, full path checked | A renamed party changes in every quiz at once           |

**Prerequisites:** a local API with a scratch MariaDB database, and an account with the admin role.
**Estimated effort:** medium; three phases, each its own pull request.

## Open Risks & Assumptions

- Nobody checks the majority rule. An admin can enter "przeciw" for 82 of 191, which the rule counts as no stance; only the hint warns about it.
- Two people taking a live quiz before and after a stance edit can get different results.
- The admin must remember which missing stances are deliberate.

## Success Criteria (Summary)

- A quiz with a new party can be created, filled, published and taken using only the panel.
- A correction to a live stance shows in the next result, without a deploy.
- No save can leave a published quiz with a question or a party that has no stance.
