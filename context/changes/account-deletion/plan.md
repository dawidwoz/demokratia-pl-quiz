# Account Deletion (S-07) Implementation Plan

## Overview

A logged-in user can delete their own account, with all saved results, on a new page "Twoje konto" (`/konto`). Deletion needs the password again, happens at once and cannot be undone. The legal texts, which today promise deletion on request, change in the same release.

## Current State Analysis

- The schema is ready. `sessions`, `email_tokens` and `saved_results` reference `users` with `ON DELETE CASCADE` (`api/migrations/0010`, `0011`, `0012`), and database tests cover the cascade. No migration is needed.
- No endpoint, store method, account page or link to one exists. The header shows the email as plain text (`src/app/app.html:10`).
- The privacy policy says self-service deletion is planned (`privacy-policy.html:135-137`), and the terms describe deletion on request only (`terms.html:73-74`). Specs pin both.
- The last-admin rule exists only in `api/scripts/set-admin.js:18-47`.

## Desired End State

- A signed-in user opens `/konto` from their email in the header, reads what will be deleted, enters the password and sees "Konto zostało usunięte". The header shows the signed-out links.
- The database holds no row for that user. Every other session of the account has ended, and the address can register again.
- The address gets one confirmation mail.
- The last admin is refused with an explanation. Other admins can delete their accounts.
- Both legal documents are at version 3 and describe this behaviour.

Verify with `npm test`, `npm --prefix api run test:db` against a scratch database, and the manual steps of each phase.

### Key Discoveries:

- Only the auth routes can write the session cookie (`api/auth-routes.js:131-135`), so the endpoint belongs under `/api/auth/`. Its CSRF guard covers POST only (`:95`), and POST through the host is proven.
- The auth handler passes the service only `ip` and `sessionToken` (`:121-124`). The `X-Quiz-User` check lives in `api/results-routes.js:69-72` and must be added for this route.
- `getSession` does not return the password hash (`api/auth-store.js:74-83`), so a lookup by id is needed.
- The results pages treat every 401 as an ended session, so a wrong password must not be a 401.
- `deliver()` and `after` already send mail after the response and log failures by code (`api/auth-service.js:93-98`, `api/auth-routes.js:138-143`).

## What We're NOT Doing

- No soft delete, grace period or undo.
- No data export, and no change of email or password while logged in.
- No notice of version 3 beyond the version number and date (owner's decision, 2027-01-02). Existing users are not asked to accept again.
- No deletion by an admin of someone else's account, and no audit record of deletions.
- No new role handling in the panel. `set-admin.js` stays the only way to change a role.
- No procedure for deleting accounts again after a backup restore.
- No change to the policy's statement about what is held in server memory.
- No account page in the dev preview, which covers only the quiz view.

## Implementation Approach

Follow the existing layers: store (SQL), service (rules), routes (HTTP), then a page built like the login form. One `DELETE` on `users` relies on the cascade. Phases 1 to 3 go into **one pull request**, merged only after the owner has approved the legal texts. Merging earlier would either publish a false policy or block every deploy.

### API contract

`POST /api/auth/delete-account`, body `{password}`, header `X-Quiz-User: <id>`.

| Case | Answer |
| --- | --- |
| Deleted | `200 {"status":"ok"}`, cookie cleared, mail after the response |
| Not same-origin | `403 csrf_rejected` (existing guard) |
| `password` missing, not a string, empty or over 1024 characters | `400 invalid_request` |
| No valid session, or the account is already gone | `401 unauthenticated`, cookie cleared when one was sent |
| The page shows another user, or the header is missing | `409 account_changed` |
| More than 5 attempts in 15 minutes | `429 rate_limited` |
| Wrong password | `403 wrong_password` |
| The last admin | `409 last_admin` |
| Hashing queue full, database failure | `503 unavailable` |

After the "Deleted" row, the checks run in the order of the table, except that a full hashing queue or a database failure can end the request at any point.

## Critical Implementation Details

- **Counting attempts:** count the attempt before hashing and reset the counter after a correct password. Checking first and counting after a failure would let parallel requests exceed the limit. Key the limiter by user id, not by email.
- **Last admin:** in one transaction, first lock the admin rows with the same statement as `set-admin.js:21-23`, then the user row, then delete. The same lock order stops a parallel delete and revoke from removing the last two admins. Hash the password before the transaction, never inside it.
- **State sequencing in the page:** tabs re-check the session on focus, so `/me` may report "signed out" while the delete request is still waiting for its answer. The page must not cancel a running delete or switch to "signed out" because of that. On success, cancel a running re-check so an older answer cannot put the user back.
- **Unclear outcome:** after a lost connection or a 503 the account may already be gone. The page must not say "nothing was deleted".

## Phase 1: Account deletion API

### Overview

The endpoint works end to end and is tested without the front end.

### Changes Required:

#### 1. Store

**File**: `api/auth-store.js`

**Intent**: Read an account by id for the password check, and delete it safely with the last-admin rule.

**Contract**: `findUserById(id)` returns the same shape as `findUserByEmail` or `null`. `deleteUser(id)` runs in `db.transaction` and returns `'deleted'`, `'last_admin'` or `'not_found'`. It relies on the cascade for the other tables.

#### 2. Limit

**File**: `api/auth-config.js`

**Intent**: Separate budget, so mistakes here do not block logging in and the other way round.

**Contract**: `LIMITS.deleteAttemptsPerUser: { max: 5, windowMs: 15 minutes }`.

#### 3. Service

**File**: `api/auth-service.js`

**Intent**: Apply the rules of the API contract above, in its order.

**Contract**: `deleteAccount(body, { sessionToken, shownUser })`, returning the usual `{ status, body, clearSession?, after? }`. `'not_found'` from the store is answered as `401 unauthenticated`. The mail goes through `deliver()`; when the hourly mail budget is used up, the account is still deleted and no mail is sent. A failed mail never changes the answer.

#### 4. Route

**File**: `api/auth-routes.js`

**Intent**: Expose the method and pass it the user the page is showing.

**Contract**: `'POST /api/auth/delete-account': { name: 'deleteAccount', body: true }`. The context gains `shownUser`, the raw `x-quiz-user` header. Other methods ignore it.

#### 5. Mail

**File**: `api/mail-templates.js`, `api/mailer.js`

**Intent**: Tell the owner of the address that the account is gone, in case someone else deleted it.

**Contract**: `accountDeleted()` and `sendAccountDeleted(to)`. Plain text, no link, no gendered forms. Subject: "Konto usunięte – Z kim mi po drodze". Body:

> Dzień dobry,
>
> konto w serwisie „Z kim mi po drodze” założone na ten adres e-mail zostało usunięte razem ze wszystkimi zapisanymi wynikami. Tej operacji nie można cofnąć.
>
> Jeśli to nie była Twoja decyzja, ktoś mógł poznać Twoje hasło. Zmień je wszędzie tam, gdzie go używasz, i napisz do nas, odpowiadając na tę wiadomość.

#### 6. Tests and fakes

**File**: `api/test/support/fake-auth-store.js`, `auth-service.test.js`, `auth-routes.test.js`, `mailer.test.js`, `auth-store.db.test.js`

**Intent**: Cover every row of the API contract and the rules that protect data.

**Contract**: The fakes gain `findUserById`, `deleteUser` (also drops sessions and tokens) and `sendAccountDeleted`. Named cases:
- success clears the cookie, ends the other sessions of the account and frees the address for registration;
- a wrong password, another shown user and a missing header delete nothing;
- the sixth attempt is 429, also when the attempts run in parallel, while login still works;
- an admin can be deleted while another admin exists; the last one cannot;
- a mail failure or an empty mail budget still gives 200;
- nothing logs the email, password or token;
- on the real database: all four tables lose the user's rows and keep another user's; two admins deleted at the same time leave exactly one.

#### 7. API documentation

**File**: `api/README.md`

**Intent**: Document the endpoint, its errors, the limit, the last-admin rule and the mail.

**Contract**: The accounts table, "Common errors", "Limits", the `X-Quiz-User` note and "Granting the admin role".

### Success Criteria:

#### Automated Verification:

- API tests pass: `npm run test:api`
- Real-SQL tests pass against a scratch database: `npm --prefix api run test:db` (also run by CI on the pull request)
- Formatting is clean on changed files: `npx prettier --check api`

#### Manual Verification:

- With the local API in `MAIL_TRANSPORT=console` mode, deleting a test account by request returns 200, prints the confirmation mail and leaves no row for that user in the four tables

**Implementation Note**: Pause after this phase for manual confirmation before the next one.

---

## Phase 2: "Twoje konto" page

### Overview

The user can reach the page from the header and delete the account there.

### Changes Required:

#### 1. Client calls and state

**File**: `src/app/auth/auth-api.ts`, `src/app/auth/auth-state.ts`

**Intent**: Send the request and sign the user out in the app on success.

**Contract**: `AuthApi.deleteAccount(password, userId)` posts `{password}` with `X-Quiz-User`. `AuthState.deleteAccount(password)` uses the signed-in user's id; on success it cancels a running re-check and sets `user` to `null`. The password is never kept or put in a URL.

#### 2. Messages

**File**: `src/app/auth/auth-messages.ts`

**Intent**: One mapping from API answers to text, as for the other forms.

**Contract**: `deleteAccountMessage(problem)`:

| Problem | Text |
| --- | --- |
| `wrong_password` | "Nieprawidłowe hasło." |
| `last_admin` | "To jedyne konto administratora serwisu, więc nie można go teraz usunąć. Najpierw trzeba nadać tę rolę innej osobie." |
| `account_changed` | "Konto nie zostało usunięte: w tej przeglądarce zalogowano inne konto." |
| 401 | "Sesja wygasła. Zaloguj się ponownie, aby usunąć konto." |
| 429 | the shared text |
| no connection, 5xx | "Nie udało się potwierdzić, czy konto zostało usunięte. Spróbuj ponownie za chwilę." |

#### 3. Page

**File**: `src/app/auth/account/account.ts`, `account.html`, `account.spec.ts`, `src/app/app.routes.ts`, `src/app/app.routes.spec.ts`

**Intent**: Show the account, explain the consequences, take the password and confirm the result.

**Contract**: Route `konto`, title "Twoje konto | Z kim mi po drodze", page heading "Twoje konto". It uses only existing tokens and global classes. States:
- **Loading**, until `auth.ready()`.
- **Signed out**: a notice with a link to `/logowanie`.
- **Signed in**: the email, then the section "Usuń konto" with the text "Usuniemy od razu Twoje konto i wszystkie zapisane wyniki. Tej operacji nie można cofnąć. Kopie zapasowe dostawcy hostingu znikają w ciągu 31 dni." Below it a password field (`autocomplete="current-password"`), the button "Usuń konto na stałe" (busy: "Usuwanie…", disabled) and the link "Nie pamiętam hasła".
- **Deleted**: the heading changes to "Konto zostało usunięte" and takes the focus. Text: "Usunęliśmy konto i wszystkie zapisane wyniki. Potwierdzenie wysyłamy na adres e-mail tego konta." and a link to the quizzes.

Behaviour on errors: the password is cleared after every failed attempt. A wrong password moves the focus to the field. `account_changed` and 401 also call `auth.refresh()`, and the message stays visible. After a lost connection or 5xx the page calls `auth.recheck()`; if the user turns out to be signed out, it adds "Jeśli nie możesz się już zalogować na to konto, zostało usunięte." A change to another signed-in user clears the form.

#### 4. Header

**File**: `src/app/app.html`, `src/app/app.scss`, `src/app/app.spec.ts`

**Intent**: Make the email the way to the page.

**Contract**: The email becomes a link to `/konto` with the accessible name "Twoje konto: <email>", keeps `data-testid="user-email"` and is still shortened when long. The header test expects the new link.

### Success Criteria:

#### Automated Verification:

- App tests pass, including every page state and error above, the stale re-check and no storage writes: `npm run test:app`
- Style guard passes: `npm run test:ui`
- Production build succeeds: `npm run build`
- Formatting is clean on changed files: `npx prettier --check src`

#### Manual Verification:

- With the local app, a user with saved results deletes the account, sees the confirmation and can no longer log in; the same address can register again with an empty "Moje wyniki"
- A second tab that was signed in shows the signed-out header when it gets the focus
- A page left open for one account refuses to delete after another account logs in in a second tab
- The page and header look right in both themes, on a desktop and at 390px, and the form works with the keyboard only

**Implementation Note**: Pause after this phase for manual confirmation before the next one.

---

## Phase 3: Legal texts and project documents

### Overview

The documents say what the app does, and the owner approves them.

### Changes Required:

#### 1. Privacy policy

**File**: `src/app/legal/privacy-policy/privacy-policy.html`, `privacy-policy.spec.ts`

**Intent**: Replace the promise of a planned feature with the real one and mention the new mail.

**Contract**: Proposed text, which the owner may edit:
- Section 7, last paragraph: "Konto możesz usunąć samodzielnie na stronie „Twoje konto”. Usuwamy wtedy od razu konto, zapisane wyniki i sesje, a na adres e-mail konta wysyłamy jedną wiadomość z potwierdzeniem. Możesz też poprosić nas o usunięcie konta. W tej sprawie i aby skorzystać z pozostałych praw, napisz na adres {{ contact }}." "Twoje konto" links to `/konto`.
- Purposes, the list of account mails: add "potwierdzenie usunięcia konta".
- Cookie: "znika po wylogowaniu lub usunięciu konta".

The test "by request until self-service exists" is replaced by one for the new text. The backup and retention sentences stay.

#### 2. Terms

**File**: `src/app/legal/terms/terms.html`, `terms.spec.ts`

**Intent**: Describe self-service deletion and keep the request route.

**Contract**: Section 8: "Możesz w każdej chwili usunąć konto na stronie „Twoje konto” albo poprosić nas o to (adres w punkcie 1). Usuwamy je wraz ze wszystkimi zapisanymi wynikami. Możemy zablokować konto, jeśli narusza ono Regulamin."

#### 3. Version and review flag

**File**: `src/app/legal/legal.config.ts`, `api/auth-config.js`

**Intent**: Publish the change as version 3, after review.

**Contract**: `TERMS_VERSION` is `'3'` in both files. `EFFECTIVE_DATE` is the planned deploy date. `LEGAL_REVIEWED` is `false` while the text is being edited and becomes `true` only after the owner approves it. Tests that inject their own version `'2'` stay as they are.

#### 4. Project documents

**File**: `CLAUDE.md`, `context/foundation/prd.md`

**Intent**: Keep the sources of truth current.

**Contract**: `CLAUDE.md` "Project state": account deletion exists (route, endpoint, password, last admin), only S-08 is missing, legal texts are at version 3 with the review date. `prd.md` "Access Control": a user deletes their account with the password; the last admin must first pass on the role.

### Success Criteria:

#### Automated Verification:

- The whole test suite passes, including the check that both `TERMS_VERSION` values match: `npm test`
- The go-live guard passes after the review: `node scripts/check-go-live.mjs`
- Production build succeeds after the version change: `npm run build`

#### Manual Verification:

- The owner has read and approved both texts and the confirmation mail, and the effective date is right
- The pull request contains phases 1 to 3 together and its CI run is green

**Implementation Note**: Do not merge before the owner's approval. Pause here for it.

---

## Phase 4: Release and production check

### Overview

The feature is live and checked with a throwaway account.

### Changes Required:

#### 1. Deploy

**File**: none (workflow `deploy-vhpl.yml`, started by the owner)

**Intent**: Publish the merged commit.

**Contract**: The usual manual workflow. No migration, new variable or secret.

### Success Criteria:

#### Automated Verification:

- The deploy workflow finishes with a green smoke check

#### Manual Verification:

- On `quiz.demokratia.pl`, a new test account with one saved result can be deleted, the confirmation mail arrives, and logging in afterwards fails
- The legal pages show version 3 and the right date

---

## Testing Strategy

### Unit Tests:

- Service: each row of the API contract, the attempt limit in parallel, mail budget and mail failure.
- Page: each state, each error text, focus after success and after a wrong password, a delete finishing after `/me` said "signed out".

### Integration Tests:

- HTTP: register, verify, log in twice, delete in one session, check that the other has ended, register again.
- Database: full cascade, another user's data untouched, last admin, two parallel admin deletes.

### Manual Testing Steps:

1. Start the API with the dev-only variables from `api/README.md` and run `npm start`.
2. Register, verify, save two results and open `/konto` in two tabs.
3. Enter a wrong password, then the right one. Check the message, the focus and the second tab.
4. Grant a test account the admin role locally and try to delete it as the only admin.
5. Stop the API and submit the form: the text must not claim that nothing was deleted.

## Performance Considerations

One password hash per attempt, in the same queue as login (2 at once, 20 waiting). Locking the admin rows reads the whole `users` table, which is acceptable at the planned 50 users and already done by `set-admin.js`.

## Migration Notes

- No schema change.
- After the deploy, saving a result from a page opened earlier fails with `consent_outdated` and asks for a refresh. This is existing behaviour for a version change.
- A rollback restores the older code and legal texts together. Rows that recorded version 3 stay valid.

## References

- Related research: `context/changes/account-deletion/research.md`
- Last-admin rule: `api/scripts/set-admin.js:18-47`
- Same-user check: `api/results-routes.js:69-72`
- Form pattern: `src/app/auth/login/login.ts`, `login.html`
- Focus after a state change: `src/app/quiz-run/quiz-run.ts:317-322`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Account deletion API

#### Automated

- [x] 1.1 API tests pass: `npm run test:api` — 083316d
- [x] 1.2 Real-SQL tests pass against a scratch database: `npm --prefix api run test:db` (also run by CI on the pull request) — 083316d
- [x] 1.3 Formatting is clean on changed files: `npx prettier --check api` — 083316d

#### Manual

- [x] 1.4 With the local API in `MAIL_TRANSPORT=console` mode, deleting a test account by request returns 200, prints the confirmation mail and leaves no row for that user in the four tables — 083316d

### Phase 2: "Twoje konto" page

#### Automated

- [x] 2.1 App tests pass, including every page state and error above, the stale re-check and no storage writes: `npm run test:app` — 4ea9ad0
- [x] 2.2 Style guard passes: `npm run test:ui` — 4ea9ad0
- [x] 2.3 Production build succeeds: `npm run build` — 4ea9ad0
- [x] 2.4 Formatting is clean on changed files: `npx prettier --check src` — 4ea9ad0

#### Manual

- [x] 2.5 With the local app, a user with saved results deletes the account, sees the confirmation and can no longer log in; the same address can register again with an empty "Moje wyniki" — 4ea9ad0
- [x] 2.6 A second tab that was signed in shows the signed-out header when it gets the focus — 4ea9ad0
- [x] 2.7 A page left open for one account refuses to delete after another account logs in in a second tab — 4ea9ad0
- [x] 2.8 The page and header look right in both themes, on a desktop and at 390px, and the form works with the keyboard only — 4ea9ad0

### Phase 3: Legal texts and project documents

#### Automated

- [x] 3.1 The whole test suite passes, including the check that both `TERMS_VERSION` values match: `npm test` — b699161
- [x] 3.2 The go-live guard passes after the review: `node scripts/check-go-live.mjs` — b699161
- [x] 3.3 Production build succeeds after the version change: `npm run build` — b699161

#### Manual

- [x] 3.4 The owner has read and approved both texts and the confirmation mail, and the effective date is right — b699161
- [x] 3.5 The pull request contains phases 1 to 3 together and its CI run is green

### Phase 4: Release and production check

#### Automated

- [x] 4.1 The deploy workflow finishes with a green smoke check

#### Manual

- [x] 4.2 On `quiz.demokratia.pl`, a new test account with one saved result can be deleted, the confirmation mail arrives, and logging in afterwards fails
- [x] 4.3 The legal pages show version 3 and the right date
