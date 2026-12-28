# Save quiz result (S-04) — Plan Brief

> Full plan: `context/changes/save-quiz-result/plan.md`
> Research: `context/changes/save-quiz-result/research.md`

## What & Why

A logged-in user can save a quiz result to their account, see it again later, and delete it. Nobody but the owner can see it (PRD FR-005, roadmap S-04). A saved result shows which parties the user agrees with, so it is treated as political-opinion data under RODO Art. 9. Saving therefore needs explicit consent each time, and the legal texts move to version 2.

## Starting Point

Results are computed statelessly by `POST /api/quizzes/:id/result` and kept only in `QuizRun` memory. Accounts and sessions exist since S-03, but only `/api/auth/*` can resolve a session. The privacy policy (version 1) covers account data only.

## Desired End State

- **Result page**:
  - logged in: an unticked consent box and "Zapisz wynik" below the result, plus a warning when they already have 10 saves of that quiz;
  - anonymous: a hint to log in before taking the quiz.
- **Moje wyniki**: `/moje-wyniki` lists saves newest first with the top party or parties. `/moje-wyniki/:id` shows all party scores. Both allow deleting.
- **Server rules**: only party percentages and the quiz are stored, never answers. Results expire after 365 days, at most 10 per quiz are kept, and they are deleted with the account.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| What is saved | Party percentages, `counted`, answered/total, quiz id and title | The smallest useful snapshot; no answers stored, so the "answers not stored" promise holds | Research (owner) |
| Who computes | Server recomputes from answers sent once with the save | Stored values can't be forged; answers stay in transit only | Research (owner) |
| Content deleted | Saves survive (no FK to quizzes/parties, names copied) | Content migrations and future admin edits must not erase users' history | Research (owner) |
| Legal | Art. 9 data, `TERMS_VERSION` '2', 365-day retention | Owner's classification; explicit consent and a retention line are required | Research (owner) |
| Anonymous result | Not kept across login | Keeps the no-storage rule in `QuizRun` | Research (owner) |
| Cap | 10 newest per user per quiz ("newest" = highest id) | Owner's limit; ids break same-second timestamp ties | Research (owner) / Plan |
| Consent | Unticked checkbox on every save, version stored per row | Specific, provable consent; withdrawing it means deleting the result | Plan |
| Re-acceptance | Not forced for existing accounts | Per-save consent covers the new processing; no re-accept flow needed | Plan |
| Delete one result | In scope (owner only) | Withdrawing consent must be as easy as giving it | Plan |
| Anonymous hint | "zaloguj się przed rozwiązaniem quizu" + links | Explains the missing button; fulfils the register page promise | Plan |
| Cap notice | Warn only at 10 (one `GET /api/results` on the result page) | Owner preferred a precise warning over a permanent note | Plan |
| Layout | List + detail page | Owner choice; the list stays compact | Plan |
| Rate limit | 30 saves per user per hour, in memory | Protects the 3-connection pool with the existing limiter | Plan |
| Top party on the list | All parties tied at the highest percent | PRD neutrality guardrail: no alphabetical favourite | Plan |
| Storage format | `parties_json TEXT`, parsed and validated in the store | Same behaviour on MariaDB and MySQL; one DDL file | Plan |

## Scope

**In scope:**

- migration `0012`, `results-store`, `results-service`, `results-routes` and a `currentUser` helper;
- save/list/get/delete endpoints with consent, a 401 response, a rate limit and an hourly purge;
- the save panel, `/moje-wyniki` and its detail page, and the header link;
- privacy policy and terms version 2, the legal specs, `CLAUDE.md`, and PRD Open Question 8.

**Out of scope:**

- storing answers (FR-006), the "why" view for saved results, keeping results across login;
- forced terms re-acceptance;
- account deletion (S-07), PNG export (S-08), statistics (FR-007);
- DB-backed rate limits.

## Architecture / Approach

`createHandler` gets an optional `results` dependency that serves `/api/results*`. The quiz routes stay untouched and session-free. The results routes:

1. apply `no-store`;
2. check same-origin for POST/DELETE;
3. resolve the user through `auth.currentUser(req)` (401 `unauthenticated` if none);
4. call `results-service`.

To save, the service reruns the existing scoring path (`getScoringData` → `parseAnswers` → `computeResult` → `formatParties`, now exported from `scoring.js`). It then calls `results-store.saveResult`, which locks the user row, inserts, and trims to 10 per quiz in one transaction. Reads filter by the 365-day window on the DB clock, so expiry never depends on the hourly purge.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Storage | `saved_results` table, store with cap/age/ownership rules, unit and opt-in DB tests | Cap trimming racing under concurrent saves |
| 2. API | `/api/results` endpoints, consent, 401, rate limit, purge, README | Leaking answers into logs, or session code reaching the quiz routes |
| 3. Front end | Save panel, cap warning, anonymous hint, Moje wyniki list and detail, header link | Expired sessions and a stale `AuthState` on the result page |
| 4. Legal texts and docs | Version 2 policy and terms, review flag reset, docs | Deploy blocked until the owner reviews (intended) |

**Prerequisites:** S-03 merged (done). A local MariaDB/MySQL scratch database for migration 0012 and the opt-in DB test. A verified local test account.
**Estimated effort:** about 3–4 sessions across 4 phases. Phase 2 and Phase 3 are the largest.

## Open Risks & Assumptions

- Art. 9 classification and consent wording are the owner's decision, not legal advice. The owner must review them before `LEGAL_REVIEWED` goes back to true.
- Existing accounts keep `terms_version = '1'` on record. Only their saves record consent version '2'.
- A saved result can't be re-checked after party positions change (PRD Open Question 8, accepted). The detail page says so.
- The in-memory rate limit resets on restart, as for auth.

## Success Criteria (Summary)

- A logged-in user saves a result with explicit consent and finds it in "Moje wyniki". Nobody else can read it.
- No answers are stored or logged. At most 10 results per quiz are kept, and none older than 365 days is ever shown.
- The texts are at version 2, and the deploy guard blocks production until the owner approves them.
