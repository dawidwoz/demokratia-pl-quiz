<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Admin Party Positions (S-06)

- **Plan**: context/changes/admin-party-positions/plan.md
- **Scope**: Full plan (PR 24, commits 81dfd7a, 3060ed1, 743bd1d, 63badc0)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2027-01-02
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Checks run for this review, all passing: 229 app tests, 292 API tests, style guard, build, Prettier and the quiz content check. CI ran the 49 database tests on 63badc0. Manual rows are ticked on the owner's word; the repository holds no other evidence for them.

## Findings

### F1 — A refused rename moves focus to the wrong field

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/admin/party-list/party-list.ts, `send()`, `showInvalid`
- **Detail**: Focus goes to the first `[aria-invalid="true"]` on the page. If the add field is marked too, it comes first. Reproduced in a browser: add a party, rename another one to a taken name; the message appears at the rename field, but focus lands in "Nazwa nowej partii".
- **Fix**: Focus the field of the form that was sent (`#new-party` or `#rename-party`), and add a test with both fields invalid.
- **Decision**: FIXED (focus by form, with a test)

### F2 — The empty add field reports an error nobody caused

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/admin/party-list/party-list.ts, `add()`; party-list.html:42
- **Detail**: After a party is added, focus returns to the empty field. Leaving it shows "Wypełnij to pole." in red, although the party was added. Tabbing through the page does the same. Reproduced in a browser. It also sets up F1 in ordinary use. A lost click caused by the layout shift was suspected but did not happen when tried.
- **Fix**: Show the "required" error of the add form only after an attempt to add, and add a test.
- **Decision**: FIXED (shown only after an attempt to add, with a test)

### F3 — An address without slashes is accepted and gives a broken link

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: api/quiz-rules.js, `isHttpUrl`; src/app/admin/form-fields.ts, `isHttpUrl`
- **Detail**: `https:sejm.gov.pl/x` passes validation, but as a link it leads to a page on our own site. Confirmed with Node. Not a security problem: only http and https pass. The rule is older than this change, which now also uses it for stance sources.
- **Fix**: Also require `//` after the scheme, in both places, with a test.
- **Decision**: FIXED (slashes required on the server and in the form, with tests)

### F4 — The list of parties can show an outdated name

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/app/admin/party-list/party-list.ts, `cancelRename()`; api/admin-quiz-store.js, `renameParty`
- **Detail**: If a rename is stored but the answer is lost, "Anuluj" shows the old name until the page is reloaded. Also, parties have no version, so of two admins renaming the same party the later one wins without a warning.
- **Fix**: Load the list again when a rename with an unknown outcome is cancelled; accept the second case while there are one or two admins.
  - Strength: Small, and the list shows what is stored.
  - Tradeoff: One more request in a rare case; two admins can still overwrite each other.
  - Confidence: HIGH — traced in the code.
  - Blind spot: Not reproduced in a browser.
- **Decision**: DISMISSED (owner, 2027-01-02)

### F5 — Focus is lost after some reloads of the stances page

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/admin/quiz-stances/quiz-stances.ts, `load()`
- **Detail**: "Odrzuć moje zmiany i wczytaj ponownie" removes the pressed button. Focus returns only if the open question still exists. If it was deleted elsewhere, or loading fails, focus is lost, against the focus rule in CLAUDE.md. Traced in the code, not reproduced.
- **Fix**: Move focus to the page heading (`tabindex="-1"`) in those cases.
- **Decision**: DISMISSED (owner, 2027-01-02)

### F6 — Some promised tests are only partly there

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: quiz-stances.spec.ts, party-list.spec.ts, api/test/admin-quiz-store.db.test.js
- **Detail**: The plan promises each refusal on both pages. Untested: `account_changed` offering the login link, a network failure on the stances page, and 401/403 on the first load. Removing the last stance of a question in a draft is not tested either (of a party it is). The code for these cases was read and looks right.
- **Fix**: Add these cases.
- **Decision**: DISMISSED (owner, 2027-01-02)

### F7 — Literal sizes in a stylesheet that is now shared

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/app/admin/question-cards.scss:3-15
- **Detail**: `1.2rem`, `0.75rem` and `1rem` instead of the tokens CLAUDE.md asks for. They were moved unchanged from quiz-editor.scss, but two pages use them now.
- **Fix**: Replace them with tokens and check both pages.
- **Decision**: DISMISSED (owner, 2027-01-02)

## Notes, no action needed

- `publishProblems` runs only when a save removes a stance, not on every save as the plan says. The result is the same: adding or changing a stance cannot break the rule.
- The question about unsaved changes is worded for closing a question, not for leaving the page as in the guard.
- A stance from a declaration can be saved without a link. That follows the plan and the PRD: the panel reminds of the rule but does not check it.
- roadmap.md: S-06 is still `in-progress`, and its backlog row still says it waits for S-05. Update both when archiving.
