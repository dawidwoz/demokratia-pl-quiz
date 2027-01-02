<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Result image export

- **Plan**: context/changes/result-image-export/plan.md
- **Scope**: Full plan (commits ead6a9a, 73ac4f6)
- **Reviewed phases**: 1, 2
- **Date**: 2027-01-02
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

Automated checks, run on 73ac4f6: app tests 280 passed; API tests 309 passed, 0 failed, 51 skipped; style guard passed; no literal colours; production build 400.25 kB without warnings; committed files formatted (Prettier flags two working copies only because of CRLF checkout).

Manual checks: 2.4-2.9 confirmed by the owner on 2027-01-02 (2.8 and 2.9 after the review); no recorded evidence. The verdicts above are as of the review, before the fixes.

The image footer differs from the plan at the owner's request (change.md, Notes). The masculine form "Ciekawy" breaks the CLAUDE.md UI rule; the owner chose to keep it on 2027-01-02, so it is not a finding.

## Findings

### F1 — Image is one solid colour in high-contrast mode

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/ui/result-image/result-image-saver.ts:72
- **Detail**: With Windows contrast themes (`forced-colors: active`) the browser overrides `color` on the probe element, so every token resolves to the same colour. The PNG is unreadable while the page says "Obraz gotowy". The reviewer reproduced the lookup in headless Chromium on a standalone page, not in the app: all tokens gave rgb(0,0,0), and `forced-color-adjust: none` on the probe restored them.
- **Fix**: Set `forced-color-adjust: none` on the probe and assert it in the saver spec.
- **Decision**: FIXED — confirmed in the app with Edge and emulated forced colours: 1 distinct colour in the PNG without the fix, 1006 with it

### F2 — Planned test for a signed-in user is missing

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/app/quiz-run/quiz-run.spec.ts:454
- **Detail**: The plan lists the button for an anonymous visitor, a signed-in user and before `auth.ready()`. Only the signed-in case has no test. The template is correct, so this is a coverage gap, not a bug.
- **Fix**: Extend the test with a signed-in user.
- **Decision**: FIXED

### F3 — PRD still says export needs an account in one note

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/prd.md:75
- **Detail**: "konto tylko do zapisu/eksportu/porównania" contradicts the changed FR-008 and Access Control.
- **Fix**: Add a dated note under that line, as done for FR-008.
- **Decision**: FIXED

### F4 — Keyboard focus may be lost while the image is made

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/app/ui/result-image/result-image.html:6
- **Detail**: The focused button becomes `disabled`, so some browsers drop focus to the page body. Not reproduced. The existing save button uses the same pattern.
- **Fix**: Use `aria-disabled` instead; `save()` already ignores a second click.
  - Strength: Keeps the user's place, also after an error that says to try again.
  - Tradeoff: Needs a style for `aria-disabled` and spec changes; differs from the other buttons.
  - Confidence: MEDIUM — known browser behaviour, not reproduced here.
  - Blind spot: How long the button is really disabled on a slow phone.
- **Decision**: SKIPPED

### F5 — Success text does not know whether the file was saved

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/ui/result-image/result-image.html:17
- **Detail**: A page gets no signal that a download succeeded. Browsers built into apps such as Messenger may ignore it. From general knowledge, not tested.
- **Fix**: Add a sentence saying what to do when there is no file: open the page in a regular browser.
- **Decision**: SKIPPED

### F6 — Disclaimer is about 7px on a phone

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/app/ui/result-image/result-image-layout.ts (SMALL, 20px)
- **Detail**: The owner asked for small text in the corner. At 390px width, 20px of 1080px renders at about 7px.
- **Fix**: Raise it to 24px (about 9px), still the smallest text on the image.
- **Decision**: SKIPPED

### F7 — Small leftovers: copied wording, date signal

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/app/ui/result-image/result-image-content.ts:57, src/app/quiz-run/quiz-run.ts:76
- **Detail**: Party texts are copied from `party-results.html` and no test links them. `resultDate` is not cleared in `load()` and `restart()` as planned, without a visible effect because it is only read together with a result.
- **Fix**: Add a spec comparing the image texts with the rendered `PartyResults`; leave the signal as it is.
- **Decision**: SKIPPED
