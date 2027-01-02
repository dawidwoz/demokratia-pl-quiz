# Result Image Export Implementation Plan

## Overview

Add a "Pobierz obraz" button to the fresh result (`/quiz/:id`) and the saved result (`/moje-wyniki/:id`). It draws the result as a PNG in the browser and downloads it. The button works without an account, which changes FR-008 (owner decision, 2027-01-02). No API, database or dependency changes.

## Current State Analysis

- Both screens hold `parties`, `answered` and `total` and draw them with `app-party-results` (`src/app/quiz-run/quiz-run.html:30`, `src/app/my-results/saved-result.html:40`).
- The API already rounds and sorts the parties (`api/scoring.js:80-94`).
- There is no canvas, `Blob` or download code in the app, and no CSP in the repo.
- Colours are `light-dark()` tokens in `src/styles.scss:8-23`. The bars are styled spans, so they have to be redrawn.
- FR-008, the PRD access rules and the roadmap outcome say that export needs an account.

## Desired End State

Anyone who sees a result can press "Pobierz obraz" and get `z-kim-mi-po-drodze-wynik.png`, drawn in the theme the page shows. The image lists every party with the same numbers, wording and order as the page. One sentence by the button says that the file may reveal political views and outlives the saved result and the account. If the image cannot be made, the page says so and the button can be used again. The PRD and the roadmap say that export needs no account.

### Key Discoveries:

- Canvas ignores a raw `light-dark(...)` value, but accepts `getComputedStyle(element).color` of an element that uses the token (checked in Chromium 156; see `research.md`, section 3).
- In jsdom `getContext()` returns `null` and `toBlob()` never calls its callback, so an unstubbed `await` would hang a test.
- `npm run test:ui` does not scan `.ts`, so it will not catch a literal colour in the drawing code.
- A party name can have 120 characters and a quiz title 200 (`api/migrations/0003_create_parties.sql:3`, `0002_create_quizzes.sql:3`).
- `SavedResultPage` clears its result when the user signs out or changes (`src/app/my-results/saved-result.ts:125-142`).

## What We're NOT Doing

- No sharing button, system share sheet, public link or social media preview.
- No server rendering and no new npm dependency.
- No change to what happens at login: the result is still lost, and saving still needs an account before the quiz. The save hint (`quiz-run.html:135-139`) stays as it is.
- No answers, stances, justifications, email address or account data on the image.
- No top-party headline, ranking numbers, party colours or logos.
- No change to the privacy policy, the terms, `TERMS_VERSION` or `LEGAL_REVIEWED`.
- No export from the list at `/moje-wyniki`.
- No correction of the old `podrodze.demokratia.pl` address in the PRD.

## Implementation Approach

Split the work into three parts, so that most of it can be tested without a canvas:

1. **Content**: a pure function turns a result into the texts on the image.
2. **Layout**: a pure function turns the content into positioned texts and bars plus a total height. It takes a text-measuring function as an argument.
3. **Drawing and saving**: a thin injectable service reads the colours, paints the layout on a canvas and starts the download.

A shared component in `src/app/ui/` holds the button, the privacy sentence and the status. Both screens use it.

## Critical Implementation Details

- **Colours**: resolve each token when the button is pressed, by setting `color: var(--token)` on a temporary element in the document, reading the computed `color` and removing the element. Reading the custom property itself does not work. Keep literal colours out of the `.ts` files.
- **Download timing**: revoke the object URL with a delay, not right after the click, because some browsers start reading it later.
- **Late results**: if the component is destroyed or gets another result while the image is being made, do not download it. Otherwise a file could appear after the user has signed out.

## Phase 1: Drawing the image

### Overview

Everything needed to turn a result into a PNG file, covered by tests. Nothing in the app uses it yet.

### Changes Required:

#### 1. Image content

**File**: `src/app/ui/result-image/result-image-content.ts`

**Intent**: Build the texts of the image from a result, so that the wording can be tested on its own and matches the page.

**Contract**: Input: quiz title, `PartyResult[]`, `answered`, `total`, a date, `saved: boolean`, `isSample: boolean`. Output, in this order:

- brand "Z kim mi po drodze" and the quiz title;
- "Wynik z dd.MM.yyyy" for a fresh result, "Wynik zapisany dd.MM.yyyy" for a saved one (the user's local date);
- "Twoje odpowiedzi: {answered} z {total} pytań";
- for a sample quiz: "Quiz przykładowy: partie i ich stanowiska są zmyślone.";
- every party in the order given: name, "{percent}%" or "brak danych", and the same basis text as `party-results.html:18-25`, including "nie miała" for a saved result;
- for a saved result: "Treść quizu mogła się zmienić od czasu zapisu.";
- "To orientacyjna wskazówka, a nie rekomendacja." and "quiz.demokratia.pl".

The function does not sort, round or drop parties.

#### 2. Image layout

**File**: `src/app/ui/result-image/result-image-layout.ts`

**Intent**: Place the content on a fixed-width image and work out its height, whatever the text lengths and the number of parties.

**Contract**: Takes the content and `measure(text, font) => number`. Returns width 1080, a height and a list of draw items (text, bar, panel), each naming a colour token, never a colour. Rules:

- text wraps at spaces, and a single word wider than the line is broken;
- a party name never runs into its percent, which keeps its own column;
- the bar has the proportions of `route-line.scss:1-57`, with the point inside the line at 0 and 100;
- a party with `percent: null` has no bar;
- every party gets the same fonts and colours; "brak danych" is muted, as on the page.

#### 3. Drawing and saving

**File**: `src/app/ui/result-image/result-image-saver.ts`

**Intent**: Paint the layout and give the file to the browser. This is the only part that touches the DOM and the canvas, so tests and the state preview can replace it.

**Contract**: An injectable service with two methods. `create(content): Promise<Blob>` rejects when there is no 2D context or `toBlob` gives `null`. `download(blob): void` saves the file as `z-kim-mi-po-drodze-wynik.png` through a temporary link. The font family is read from `body`. Nothing is written to browser storage and no request is sent.

#### 4. Tests

**File**: `src/app/ui/result-image/*.spec.ts`

**Intent**: Cover the content, the layout and the failure paths of the saver, with a fake `measure` and a stubbed canvas.

**Contract**: The cases are listed under Testing Strategy.

### Success Criteria:

#### Automated Verification:

- App tests pass, including the new content, layout and saver specs: `npm run test:app`
- Style guard passes: `npm run test:ui`
- Production build passes without a budget warning: `npm run build`
- No literal colour in the new code: `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(" src/app/ui/result-image --include=*.ts --exclude=*.spec.ts` finds nothing

**Implementation Note**: This phase has no manual checks, because nothing is visible yet. The look of the image is checked in phase 2.

---

## Phase 2: Button and documents

### Overview

Show the button on both result screens, make its states visible in the developer preview and bring the documents in line with the decision to drop the account requirement.

### Changes Required:

#### 1. Export component

**File**: `src/app/ui/result-image/result-image.ts` (with its template, styles and spec)

**Intent**: One component for both screens: the button, the privacy sentence, progress and errors.

**Contract**: `app-result-image` takes the same inputs as the content function. States:

- idle: button "Pobierz obraz" (`data-action="export-image"`), class `button`, and a `.hint`: "Obraz powstaje w przeglądarce i nie trafia na serwer. Może ujawniać Twoje poglądy polityczne. Usunięcie wyniku lub konta nie usunie pobranego pliku.";
- working: the button is disabled and reads "Tworzenie obrazu…", and a second press does nothing;
- done: `role="status"`, "Obraz gotowy. Szukaj go w pobranych plikach.";
- failed: `.notice.error` with `role="alert"`, "Nie udało się utworzyć obrazu. Spróbuj ponownie.", and the button works again.

A new result clears the done and failed states. The hint is linked to the button with `aria-describedby`; the id must be unique, because the preview page shows many copies.

#### 2. Fresh result

**File**: `src/app/quiz-run/quiz-run.html`, `quiz-run.ts`, `quiz-run.spec.ts`

**Intent**: Offer the export to everyone who sees a result, signed in or not.

**Contract**: Place the component after `.columns` and before the save section, outside the `auth.ready()` and `auth.user()` conditions. Pass `quiz.title`, `quiz.isSample` and the time the result arrived, kept in a signal that is set in `submit()` and cleared in `load()` and `restart()`.

#### 3. Saved result

**File**: `src/app/my-results/saved-result.html`, `saved-result.ts`, `saved-result.spec.ts`

**Intent**: Offer the same export for a saved result.

**Contract**: Place the component after `app-party-results`, with `saved` set, `quizTitle` as the title and `savedAt` as the date. `isSample` is `false`, because a saved result does not record it.

#### 4. State preview

**File**: `src/app/dev-preview/scenarios.ts`, `preview-tile.ts`, `preview-backend.ts` or a small fake next to them

**Intent**: Show the working and failed states without breaking the browser, and leave the real export working in the other tiles so the image can be looked at.

**Contract**: `Scenario` gets an optional `image?: 'pending' | 'fail'`. When it is set, the tile uses a fake saver; otherwise it uses the real one. Add two scenarios: "Tworzenie obrazu" and "Błąd tworzenia obrazu".

#### 5. Product documents

**File**: `context/foundation/prd.md`, `context/foundation/roadmap.md`, `CLAUDE.md`

**Intent**: Record that export needs no account, with the date and the reason: the data is already on the user's screen, and logging in there would lose the result.

**Contract**:

- `prd.md`: flow step 5; the heading "Zapis, porównanie, eksport (wymagają konta)"; FR-008 ("User (including anonymous) can export…") with a dated note under the existing Socrates entry, which stays; the "Konto jest potrzebne" item in "Access Control".
- `roadmap.md`: the S-08 outcome drops "jako zalogowany". The status is left to the 10x skills.
- `CLAUDE.md`, "Project state": S-08 exists, works without an account, runs in the browser only, and where the code is.

### Success Criteria:

#### Automated Verification:

- All tests pass: `npm test`
- Production build passes without a budget warning: `npm run build`
- Changed files are formatted: `npx prettier --check` on the changed `.ts`, `.html` and `.scss` files

#### Manual Verification:

- In the preview (`/dev/podglad`), the downloaded image is readable and correct in the light and the dark theme: 100%, a tie, 0%, "brak danych" and the long party name
- The button, the hint and all four states look right in both themes, on a desktop and at 390px
- Without logging in, a finished real quiz gives an image with the same numbers and order as the page
- A saved result gives an image with the save date
- The download works in Chrome or Edge, in Firefox and on a phone (Safari on iOS if available)
- The owner accepts the privacy sentence and the changed FR-008

**Implementation Note**: After the automated checks pass, pause for the manual confirmation before closing the change.

---

## Testing Strategy

### Unit Tests:

- Content: fresh and saved wording, sample note only for a sample quiz, `null` as "brak danych", 0% as "0%", order kept for a tie, every party present.
- Layout: a long title and a 120-character name without spaces stay inside the image; the percent column is never covered; the height grows with the number of parties; no bar for `null`; the point stays inside the line at 0 and 100; two parties with data get items that differ only in text, position and bar value.
- Saver: rejects without a 2D context and when `toBlob` gives `null`; sets the file name; removes the temporary link and the colour probe; revokes the URL later.
- Component: all four states, no second export while one runs, retry after a failure, no download after the component is destroyed or the result changes.

### Integration Tests:

- `QuizRun`: the button is there for an anonymous visitor, for a signed-in user and before `auth.ready()`; pressing it sends no request and writes nothing to browser storage.
- `SavedResultPage`: the component gets the saved title, date and parties; it disappears when the user signs out.

### Manual Testing Steps:

1. Run `npm start`, open `/dev/podglad` and press "Pobierz obraz" in "Wynik bez logowania" in both themes.
2. Look at the "Tworzenie obrazu" and "Błąd tworzenia obrazu" tiles on a desktop and at 390px.
3. With the API running, finish the real quiz without logging in, export, and compare the image with the page.
4. Log in, save a result, open it from "Moje wyniki" and export it.
5. Repeat one export in Firefox and on a phone.

## Performance Considerations

The drawing code is small and has no dependency, so it can stay in the initial bundle. If the build shows a budget warning (500 kB, `angular.json:59-70`), load the saver with a dynamic import.

## Migration Notes

No data migration and no API change. The change goes live with the usual manual deploy and can be rolled back by reverting the commits. Production response headers were not checked: if the host adds a CSP that blocks `blob:` links, the download fails there, so try one export after the deploy.

## References

- Related research: `context/changes/result-image-export/research.md`
- Shared result component: `src/app/ui/party-results/party-results.html:1-28`
- Bar geometry: `src/app/ui/route-line/route-line.scss:1-57`
- Neutrality rules: `CLAUDE.md` "UI rules", `context/archive/2027-01-01-quiz-szlak-theme/change.md:49-51`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Drawing the image

#### Automated

- [x] 1.1 App tests pass, including the new content, layout and saver specs — ead6a9a
- [x] 1.2 Style guard passes — ead6a9a
- [x] 1.3 Production build passes without a budget warning — ead6a9a
- [x] 1.4 No literal colour in the new code — ead6a9a

### Phase 2: Button and documents

#### Automated

- [x] 2.1 All tests pass — 73ac4f6
- [x] 2.2 Production build passes without a budget warning — 73ac4f6
- [x] 2.3 Changed files are formatted — 73ac4f6

#### Manual

- [x] 2.4 Downloaded preview image is readable and correct in both themes — 73ac4f6
- [x] 2.5 Button, hint and all four states look right in both themes, on a desktop and at 390px — 73ac4f6
- [x] 2.6 Real quiz without logging in gives an image that matches the page — 73ac4f6
- [x] 2.7 Saved result gives an image with the save date — 73ac4f6
- [x] 2.8 Download works in Chrome or Edge, in Firefox and on a phone — 73ac4f6
- [x] 2.9 Owner accepts the privacy sentence and the changed FR-008 — 73ac4f6
