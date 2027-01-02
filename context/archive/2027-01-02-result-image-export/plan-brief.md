# Result Image Export — Plan Brief

> Full plan: `context/changes/result-image-export/plan.md`
> Research: `context/changes/result-image-export/research.md`

## What & Why

Let a user download their quiz result as a PNG image (roadmap S-08, FR-008). It is the last planned slice of the MVP roadmap and a nice-to-have. The owner decided that it should work without an account, because logging in on the result page loses the result.

## Starting Point

The fresh result and the saved result already show the same data with the same component. The app has no image or download code, and the PRD says that export needs an account.

## Desired End State

Both result screens have a "Pobierz obraz" button that anyone who sees the result can use. It saves a PNG in the current theme, with every party, the same numbers and the same order as the page. A sentence by the button explains what the file may reveal.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| How the image is made | Canvas in the browser | No new dependency or endpoint, and the result is not sent anywhere | Research |
| Where the button is | Fresh and saved result | Same data, and no need to save first | Plan |
| Who can export | Everyone, also without an account | The data is already on the screen; changes FR-008 | Plan |
| Theme of the image | The one the page shows | Looks like what the user sees | Plan |
| Privacy information | One sentence by the button, policy unchanged | Seen at the moment of the decision | Plan |
| What the button does | Downloads a file only | It is what FR-008 asks for | Plan |
| Parties on the image | All of them, in API order, all looking the same | Neutrality rules | Research |

## Scope

**In scope:**

- Drawing and downloading the PNG
- The button with its progress and error states on both screens
- Developer preview states
- PRD, roadmap and `CLAUDE.md` updates

**Out of scope:**

- Sharing buttons and public links
- Keeping a result across login
- Answers, stances or account data on the image
- Changes to the legal texts, the API or the database

## Architecture / Approach

Result → texts (pure function) → positions and height (pure function) → canvas and download (one small service). A shared component in `src/app/ui/result-image/` uses them on both screens. The two pure functions carry most of the tests, because the test environment has no canvas.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Drawing the image | Tested code that turns a result into a PNG | Long names and different fonts on each device |
| 2. Button and documents | The button on both screens, preview states, updated PRD | Downloads behave differently across browsers, mainly on iOS |

**Prerequisites:** none; S-01 to S-07 are done. A phone is needed for the last manual check.
**Estimated effort:** small, one commit per phase.

## Open Risks & Assumptions

- Canvas colours were checked only in Chromium; Firefox and Safari come in phase 2.
- Production headers were not checked. A CSP added by the host could block the download.
- The privacy policy does not mention export. The owner chose the sentence by the button instead.
- A saved result does not record that a quiz was a sample, so its image cannot say so.

## Success Criteria (Summary)

- A visitor without an account finishes a quiz and downloads an image that matches the page.
- The image is readable in both themes, with long party names and with "brak danych".
- No party stands out, and the image says that the result is not a recommendation.
