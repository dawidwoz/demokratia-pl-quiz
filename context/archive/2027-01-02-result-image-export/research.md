---
date: 2027-01-02T13:26:08+01:00
researcher: Dawid Wozniak
git_commit: 559b95bf355dfa5ee6de1ac268184b18c1d2f214
branch: main
repository: demokratia-pl-quiz
topic: "S-08: a logged-in user exports their own result as a PNG image (FR-008)"
tags: [research, codebase, quiz-run, saved-result, party-results, png-export, privacy]
status: complete
last_updated: 2027-01-02
last_updated_by: Dawid Wozniak
---

# Research: S-08, result image export

**Date**: 2027-01-02T13:26:08+01:00
**Researcher**: Dawid Wozniak
**Git Commit**: 559b95bf355dfa5ee6de1ac268184b18c1d2f214
**Branch**: main
**Repository**: demokratia-pl-quiz

## Research Question

`/10x-research result-image-export`. The change notes point to roadmap S-08 and FR-008: "Logged-in user can export their result as a PNG image." Questions derived from them:

1. Where does a result exist, and what data is available for an image?
2. Which way of producing a PNG fits this repo?
3. Which earlier decisions and legal texts constrain it?
4. What is left for the owner to decide?

Evidence is from reading the code, except one browser check, marked as such. No build or tests were run, and production was not checked.

## Summary

- **Two screens can offer the export.** The fresh result (`/quiz/:id`) and a saved result (`/moje-wyniki/:id`) both hold `parties`, `answered` and `total`, and both draw them with `app-party-results` ([quiz-run.html:30](../../../src/app/quiz-run/quiz-run.html), [saved-result.html:40](../../../src/app/my-results/saved-result.html)). One drawing function can serve both, with no new API call.
- **Recommendation: draw the PNG in the browser with canvas 2D.** It needs no new dependency or endpoint, and the result is not sent anywhere for the export. Server rendering and DOM-to-image libraries cost more here.
- **Theme colours need care.** Canvas ignored a raw `light-dark(...)` token in the browser check. A colour read from a styled element worked.
- **The PRD flow does not work today.** PRD step 5 has a user create an account after seeing the result in order to export it, but logging in on that page loses the result. S-04 chose that limitation deliberately.
- **The privacy policy does not mention export.** I found no sentence in it that a browser-only export would make false. Whether to add a sentence is the owner's decision.

## Detailed Findings

### 1. Where the result lives

| | Fresh result | Saved result |
| --- | --- | --- |
| Component | `QuizRun`, signal `result` ([quiz-run.ts:73](../../../src/app/quiz-run/quiz-run.ts)) | `SavedResultPage`, signal `result` ([saved-result.ts:38](../../../src/app/my-results/saved-result.ts)) |
| Title | `quiz.title` ([quiz.models.ts:38](../../../src/app/quiz.models.ts)) | `quizTitle`, as it was when saved (`quiz.models.ts:89-90`) |
| Scores | `answered`, `total`, `parties` (`quiz.models.ts:74-77`) | same (`quiz.models.ts:93-96`) |
| Date | none | `savedAt` (`quiz.models.ts:91-92`) |
| Sample flag | `quiz.isSample` (`quiz.models.ts:39`) | none |
| Answers and stances | in memory | never stored (`quiz.models.ts:82-85`) |
| Login | optional | required; the API answers 401 otherwise ([results-routes.js:64-67](../../../api/results-routes.js)) |

- Each party has `name`, `percent` (a whole number or `null`) and `counted` (`quiz.models.ts:50-57`).
- The API already rounds and sorts: percent descending, `null` last, ties by Polish name ([scoring.js:80-94](../../../api/scoring.js)). The image should keep the array order.
- The list page `/moje-wyniki` shows only the parties tied at the top ([top-parties.ts:3-7](../../../src/app/my-results/top-parties.ts)).

### 2. Access

- The fresh result shows its save panel only when `auth.ready()` and `auth.user()` are set; anonymous users see a hint to log in before the quiz ([quiz-run.html:88-140](../../../src/app/quiz-run/quiz-run.html)). An export button can follow the same condition.
- Inference: for a fresh result rendered in the browser, the account requirement is a UI rule only, because anonymous users already have the same data on screen. It protects no data.
- Tabs share one session. The app asks again who is signed in on window focus and when the tab becomes visible ([app.ts:19-20, 39-40](../../../src/app/app.ts)). `SavedResultPage` reloads when the user changes (`saved-result.ts:49-54`). `QuizRun` resets the save state for a new account but keeps the result (`quiz-run.ts:146-160`).

**Conflict with the PRD flow.** PRD steps 4–5 are: get the result, then optionally create an account to export it ([prd.md:42-43](../../foundation/prd.md)). Login navigates to `/` ([login.ts:44](../../../src/app/auth/login/login.ts)), and the answers live only in the `QuizRun` component ([quiz-run.ts:35-39](../../../src/app/quiz-run/quiz-run.ts)), so the result is lost. S-04 listed "Keeping an anonymous result across login" as not being done ([plan.md:57](../../archive/2026-11-29-save-quiz-result/plan.md)).

### 3. Ways to produce the PNG

| Option | Evidence | Verdict |
| --- | --- | --- |
| **Canvas 2D in the browser** | No CSP found in the repo; system fonts only. Needs manual text wrapping and drawing of the bars. | **Recommended** |
| SVG drawn to canvas | Also needs no dependency. Adds inlined colours and XML escaping of names, and still needs manual wrapping. | Workable, no clear gain |
| DOM-to-image library | New runtime dependency. Would capture the responsive layout, so a phone and a desktop would give different images. Support for `light-dark()` not checked. | Not recommended |
| Server rendering | The API has two dependencies, `mysql2` and `nodemailer` ([api/package.json](../../../api/package.json)). Needs an image library, a font with Polish letters and a binary response. The host has 2 cores and 2 GB RAM ([infrastructure.md:69](../../foundation/infrastructure.md)). | Not recommended |

**Colours and theme**

- The colour tokens are `light-dark(light, dark)` pairs ([styles.scss:8-23](../../../src/styles.scss)). `data-theme` on `<html>` sets the theme (`styles.scss:48-54`); no attribute means the system theme.
- Browser check (Chromium 156, the app's built-in browser, on a test page rather than this app): `getPropertyValue('--a')` returned the text `light-dark(#0f6470,#6cc5d0)`, and assigning it to `fillStyle` changed nothing. `getComputedStyle(element).color` returned a usable colour. `toBlob` produced an `image/png`. Firefox and Safari were not checked.
- The style guard scans `src/styles.scss` and `.scss`/`.html` files under `src/app`, not `.ts` ([check-ui-tokens.mjs:9, 106-110](../../../scripts/check-ui-tokens.mjs)). Hard-coded canvas colours would pass it, but would break the rule in `CLAUDE.md` "UI rules" and could drift from the tokens.

**Drawing**

- `app-route-line` is styled `<span>` elements, not SVG ([route-line.ts:10-13](../../../src/app/ui/route-line/route-line.ts)), so the bar has to be redrawn. Its geometry is in [route-line.scss:1-57](../../../src/app/ui/route-line/route-line.scss).
- The font stack is `system-ui` and fallbacks (`styles.scss:64-69`). Inference: text widths differ between devices, so the code must measure text.
- Lengths to handle: quiz title up to 200 characters ([0002_create_quizzes.sql:3](../../../api/migrations/0002_create_quizzes.sql)), party name up to 120 ([0003_create_parties.sql:3](../../../api/migrations/0003_create_parties.sql)). The seed content has 8 parties ([sejm-x-kadencja.json](../../../content/quizzes/sejm-x-kadencja.json)). Inference: image height should follow the number of parties.
- The brand is text in the header ([app.html:2](../../../src/app/app.html)); `public/` holds only `favicon.ico`, so there is no logo file.

**Download**

- A search of `src/`, `api/`, `scripts/` and `public/` found no use of `Blob`, `createObjectURL`, `navigator.share` or canvas, so there is no helper to reuse.
- No CSP was found in `api/`, `src/`, `public/`, `.github/` or [deploy/vhpl/.htaccess](../../../deploy/vhpl/.htaccess). The hosting could add one; live headers were not checked.

### 4. Tests and preview

- App tests run in jsdom without the `canvas` package. There `getContext()` returns `null`, and `toBlob()` never calls its callback (`node_modules/jsdom/lib/jsdom/living/nodes/HTMLCanvasElement-impl.js:24-50, 67-95`), so awaiting an unstubbed `toBlob` would hang.
- Inference: keep the image's content and layout in pure functions that take a text-measuring function, and keep the canvas and download step thin and stubbed. Check the pixels by eye.
- New UI states belong in [scenarios.ts](../../../src/app/dev-preview/scenarios.ts) (`CLAUDE.md` "UI rules"). The preview data already covers 100%, a tie, 0%, `null` and a long party name ([preview-data.ts:16-50](../../../src/app/dev-preview/preview-data.ts)). The listed scenarios cover `QuizRun` only, not the saved-result page (`scenarios.ts:30-62`).

### 5. What the image must respect

Settled rules:

- Every party looks the same: no party colours or logos, no highlighted first place, no gendered forms (`CLAUDE.md` "UI rules"; [theme change.md:49-51](../../archive/2027-01-01-quiz-szlak-theme/change.md)).
- Naming only the first of several tied parties was rejected as non-neutral ([S-04 plan.md:82](../../archive/2026-11-29-save-quiz-result/plan.md)). Inference: the image should show every party, not a "top 3".
- `null` is shown as "brak danych", never 0%, and each percent comes with "na podstawie k z M pytań" ([prd.md:128](../../foundation/prd.md), [party-results.html:6-24](../../../src/app/ui/party-results/party-results.html)).
- Individual results are not shared with other users inside the product ([prd.md:108, 147](../../foundation/prd.md)). Inference: a downloaded file fits this; a public image link would not.

Inferences about context that the image loses once it leaves the page:

- The page says the result is "orientacyjna wskazówka, a nie rekomendacja" (`quiz-run.html:24-28`) and marks sample quizzes (`quiz-run.html:18-23`). The image should carry both where they apply. A saved result has no sample flag.
- The saved page says the result is from the time of saving and the quiz may have changed (`saved-result.html:36-39`). That image should carry the save date.

### 6. Privacy and legal texts

- The policy says answers are not stored and the result returns to the browser ([privacy-policy.html:22-23](../../../src/app/legal/privacy-policy/privacy-policy.html)), that only the user sees saved results (`:49-50`), that consent is asked at every save (`:77`), and that data goes to no other recipients (`:107-108`).
- Neither legal page mentions export or download.
- Inference, not legal advice: a browser-only export adds no processing by the operator, and I found no sentence it makes false. Server rendering would add a processing purpose the policy does not list. A third-party rendering service would contradict `:107-108`.
- A downloaded file is outside the 365-day limit, result deletion and account deletion. The user could be told this next to the button or in the policy.
- If the legal texts change, `LEGAL_REVIEWED` must go back to `false` until the owner reviews them (`CLAUDE.md` "Project state"), which blocks deployment. `TERMS_VERSION` is raised only for changes users must accept again ([legal.config.ts:2-7](../../../src/app/legal/legal.config.ts)); raising it also makes saves from already open pages fail with `consent_outdated` ([results-service.js:60-61](../../../api/results-service.js)).

## Code References

- `src/app/quiz-run/quiz-run.html:88-148` - save panel, login hint and actions on the fresh result
- `src/app/my-results/saved-result.html:30-72` - saved result and its actions
- `src/app/ui/party-results/party-results.html:1-28` - the content the image has to match
- `src/app/ui/route-line/route-line.scss:1-57` - bar geometry
- `src/styles.scss:4-54` - tokens and theme switch
- `api/scoring.js:80-94` - rounding and order

## Architecture Insights

- Result data is ready for display when it reaches the front end, so the export should not recompute, re-sort or re-round anything.
- Shared UI lives in `src/app/ui/`. An export button used by both screens would fit there.
- The admin routes use dynamic imports (`src/app/app.routes.ts:47-84`). The same technique could keep drawing code out of the initial bundle if its size mattered.

## Historical Context (from prior changes)

- `context/archive/2026-11-29-save-quiz-result/plan.md:57` - no result kept across login. Still true in the code.
- `context/archive/2026-11-29-save-quiz-result/plan.md:59` - PNG export left to S-08.
- `context/foundation/prd.md:93-94` - the account requirement for export was challenged and kept.
- `context/foundation/infrastructure.md:240` - the production domain is `quiz.demokratia.pl` and `podrodze.demokratia.pl` was dropped. `prd.md:39, 61` still name the old one, so an address on the image should be `quiz.demokratia.pl`.

## Related Research

- `context/archive/2026-11-29-save-quiz-result/research.md`
- `context/archive/2026-11-21-result-position-justification/`
- `context/archive/2027-01-01-quiz-szlak-theme/`

## Open Questions

For the owner, before or during `/10x-plan`:

1. **Which screens get the export?** Suggested: both, since the data and component are shared.
2. **What happens to an anonymous user who wants the image?** Suggested: keep S-04's rule and extend the existing hint to mention export. Keeping the result across login would be a separate, larger change and would reopen the privacy rule about answers.
3. **Which theme does the image use?** Suggested: always light, so the same result gives the same colours for everyone. The alternative is the user's current theme.
4. **Does the privacy policy get a sentence about export?** Suggested: a short note next to the button (the file may reveal political views, and deleting the account does not delete it) and no policy change, subject to the owner's view.
5. **Download only, or also the phone's share sheet?** Suggested: download only; FR-008 asks for no more.

Not verified: PNG download on iOS Safari and Firefox, and the response headers on production.
