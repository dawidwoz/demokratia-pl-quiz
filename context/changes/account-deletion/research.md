---
date: 2027-01-02T12:16:28+01:00
researcher: Dawid Wozniak (with Claude Code)
git_commit: cfdedffbe2753184ec3a87aa9d73bbd03126d4d6
branch: main
repository: demokratia-pl-quiz
topic: "S-07: a logged-in user deletes their account with all saved results"
tags: [research, codebase, accounts, auth, saved-results, privacy, legal]
status: complete
last_updated: 2027-01-02
last_updated_by: Dawid Wozniak (with Claude Code)
---

# Research: account deletion (S-07)

Paths are relative to the repository root. Line numbers refer to the commit above. Source reading only: no tests, app or production host were run or inspected, except the GitHub list of deploy runs.

## Research Question

What already exists in the code, the database, the legal texts and earlier decisions that account deletion has to build on, and what is still undecided? The outcome is "user can usunąć swoje konto razem ze wszystkimi zapisanymi wynikami" (`context/foundation/roadmap.md:194-204`, NFR `context/foundation/prd.md:107`).

## Summary

- **The database is ready; no migration is needed for a hard delete.** The three tables that reference `users` (`sessions`, `email_tokens`, `saved_results`) all use `ON DELETE CASCADE`. One `DELETE FROM users WHERE id = ?` removes everything the app stores about the person, and real-SQL tests already cover the cascade.
- **What is missing:** a store method, a service method, a route, an account screen with a link to it, and new legal wording. There is no account or settings page today.
- **The legal texts must ship in the same release.** The privacy policy says self-service deletion is planned and that accounts are deleted on request. Changing it means owner review, and the deploy is blocked until `LEGAL_REVIEWED` is `true` again.
- **The last admin is unprotected on this path.** The "last admin" rule lives only in `set-admin.js`; a plain delete would bypass it.
- **Four product decisions are open:** how the user confirms, what happens for admins, whether a mail is sent, and whether the terms version goes up. See Open Questions.

## Detailed Findings

### Data: what a delete removes

| Table | Link to the user | Effect of deleting the `users` row |
| --- | --- | --- |
| `users` | the row itself: email, password hash, terms version and dates, role (`api/migrations/0009_create_users.sql:1-10`, `0013_add_user_role.sql:2-3`) | removed |
| `sessions` | `api/migrations/0010_create_sessions.sql:9` | cascade |
| `email_tokens` | `api/migrations/0011_create_email_tokens.sql:8` | cascade |
| `saved_results` | `api/migrations/0012_create_saved_results.sql:13` | cascade |

- These are the only foreign keys to `users` in `api/migrations/` (searched all files for `REFERENCES`). Quizzes, questions, positions and parties hold no author, so deleting an admin leaves no dangling reference (S-05 decided not to store who changed what: `context/archive/2027-01-01-admin-quiz-management/plan.md:46`).
- Tests: `api/test/auth-store.db.test.js:98` (sessions and tokens), `api/test/results-store.db.test.js:155` (saved results). Both run a raw `DELETE`; no store method exists yet.
- Production code already deletes from `users`: the purge of accounts unverified for 7 days (`api/auth-store.js:141-145`).
- The email becomes free at once, because the unique key goes with the row. Registering again creates a new account with a new id.

### API: where the endpoint could go

Both existing modules cover part of what deletion needs:

| Need | `api/auth-routes.js` (`/api/auth/*`) | `api/results-routes.js` (`/api/results*`) |
| --- | --- | --- |
| Clear the session cookie | yes, via `clearSession` (`:131-135`) | no; `currentUser` never sets or clears it (`:146-150` of auth-routes) |
| CSRF guard | POST only (`:95`) | POST and DELETE (`:51-55`) |
| `X-Quiz-User` check (409 `account_changed`) | no; the service gets only `ip` and `sessionToken` (`:121-124`) | yes (`:69-72`) |
| Read a JSON body | routes with `body: true` (`:102-117`) | POST only; DELETE bodies are ignored (`:87-89`) |

- A `DELETE` route added to the auth table as it stands would skip the CSRF guard, so that condition must change or the route must be a POST.
- The `X-Quiz-User` check was added after an S-04 review finding: tabs share one cookie, so an old page could act on another account (`context/archive/2026-11-29-save-quiz-result/reviews/impl-review.md:44-61`). The same risk applies here with a worse outcome: deleting the wrong account.
- HTTP method: no document records a host limit on DELETE, but none records a production check either. `DELETE /api/results/:id` is deployed; its recorded manual check used the local API (`context/archive/2026-11-29-save-quiz-result/plan.md:396`). S-05 used POST for saving "because PUT through the host is unverified" (`context/archive/2027-01-01-admin-quiz-management/plan.md:235`).
- Conventions to keep: `{status:'error', code}` bodies, `no-store`, 503 `unavailable` with only a short code in the log, no email, body or token in logs (`api/README.md:56-62`).

### Password re-check, if chosen

- `passwords.verifyPassword(password, hash)` exists (`api/passwords.js:134-139`). The session lookup returns id, email and role, not the hash (`api/auth-store.js:74-83`). `findUserByEmail` returns the hash (`:44-51`).
- Scrypt runs at most 2 hashes at once with 20 waiting; beyond that the request fails with 503 (`api/auth-config.js:35-38`). Hashing must stay outside `db.transaction` (`api/db.js:104-107`).
- Limits to reuse or mirror: 5 failed logins per email per 15 min and 30 logins per client address per 10 min (`api/auth-config.js:43-44`). Without a limit, a stolen session could be used to guess the password. Sharing the login counter would let failures on the delete form lock the login as well.
- **Error code clash.** Login answers a wrong password with 401 `invalid_credentials` (`api/auth-service.js:212-215`), while the results pages treat any 401 as an ended session (`src/app/my-results/my-results.ts:95`). The delete screen must distinguish the two, by status or by code.
- `loginMessage` says "Nieprawidłowy adres e-mail lub hasło." (`src/app/auth/auth-messages.ts:59-68`); no message covers a wrong password alone.

### Admin accounts

- `set-admin.js` refuses to revoke the last admin and locks the admin rows first (`api/scripts/set-admin.js:20-43`). No other inspected code applies this rule.
- If the last admin deleted their account, the panel would have no user until someone granted the role again with the "Set admin role" workflow. This is recoverable, and quizzes are unaffected.
- A refusal for the last admin needs the same lock order (admin rows, then the user row), otherwise two parallel deletes, or a delete and a revoke, could both pass the check.

### Concurrency and failures (from reading the code)

- **Other tabs and devices:** the session lookup joins `users` (`api/auth-store.js:76`), so a deleted user has no valid session from the next request. `GET /api/auth/me` then returns `user: null` and clears the cookie (`api/auth-service.js:252-257`); `/api/results` returns 401.
- **A save, login or token request in flight during the delete:** its insert would break the foreign key and, through the existing catch blocks, return 503. No orphan row can remain.
- **Unclear outcome:** writes time out after 5 s and are never retried (`api/db.js:98-102`), so a 503 or lost connection can follow a delete that succeeded. A repeat would then get 401. The screen should ask `/me` again rather than claim that nothing was deleted.

### Front end

- **No account page.** Routes: `src/app/app.routes.ts:17-85`. The header shows the email as plain text, not a link (`src/app/app.html:10`). `src/app/app.spec.ts:53-66` pins the exact signed-in link list, so a new header link must update that test.
- **After success:** `AuthState.user` is the only global user state; setting it to `null` updates the header and clears the pages that follow it (`src/app/auth/auth-state.ts:19-23`). The cookie is HttpOnly, so the server must clear it. `localStorage.motyw` is the theme choice, not account data.
- **Stale `/me` answer:** `refresh()` and `recheck()` are not cancelled by other actions (`auth-state.ts:25-50`), so an answer sent before the delete could briefly put the user back. The same gap exists for logout.
- **Confirmation pattern:** destructive actions confirm inline, not in a dialog. No `<dialog>` exists in `src/app`, and there is no "danger" button style. The fullest example is unpublishing a quiz, which explains the consequence and moves the focus (`src/app/admin/quiz-editor/publish-panel.html:39-82`, `publish-panel.ts:68-135`). Deleting a saved result moves no focus (`src/app/my-results/my-results.html:47-80`).
- **Password field:** no shared component. The login field uses `autocomplete="current-password"` (`src/app/auth/login/login.html:23-35`) and is the closest model.
- **Dev preview** (`/dev/podglad`) shows only the quiz view, so it will not show an account page without extra work (`src/app/dev-preview/preview-tile.ts:28`).

### Legal texts

| Place | Current text | After S-07 |
| --- | --- | --- |
| `src/app/legal/privacy-policy/privacy-policy.html:135-137` | "Samodzielne usuwanie konta w serwisie jest planowane; do czasu jego udostępnienia usuniemy konto … na Twoją prośbę." | **untrue** |
| `src/app/legal/terms/terms.html:73-74` | "Możesz w każdej chwili poprosić o usunięcie konta (adres w punkcie 1)…" | incomplete: deletion on request only |
| `privacy-policy.html:113-114` | the cookie "znika po wylogowaniu" | incomplete: deletion clears it too |
| `privacy-policy.html:83`, `:93-94` | data kept until the account is deleted; deletion removes all saved results | true with a hard delete |
| `privacy-policy.html:97-98` | host backups up to 31 days, also after deletion | still true; the delete screen should not promise more |

- Tests pin the old wording: `privacy-policy.spec.ts:86-88` and `terms.spec.ts:59-62`.
- Any text change sets `LEGAL_REVIEWED` to `false` (`CLAUDE.md`, "Project state"). `scripts/check-go-live.mjs` then fails and blocks every deploy of that commit, so merge only once the owner has approved the text.
- `TERMS_VERSION` ('2') must match in `src/app/legal/legal.config.ts:10` and `api/auth-config.js:31` (tested). It goes up only for changes "users must accept again" (`legal.config.ts:5-6`). Raising it makes saves from tabs with the old version fail with 409 `consent_outdated` (`api/results-service.js:61`).

### Data that outlives the delete

- **Host backups:** twice a day, kept 31 days (`context/foundation/infrastructure.md:69,190`). Disclosed in the policy. Restoring one would bring deleted accounts back; no inspected document covers that case.
- **Process memory:** rate-limit keys can hold the email until their window ends (at most 1 h) or the process restarts (`api/rate-limit.js:3-6`, `api/auth-config.js:41-50`). The policy mentions only the IP address as held in memory (`privacy-policy.html:53-57`).
- **Application logs:** short codes only; no audit record of a deletion would exist unless added.
- **Mail and host logs:** no retention is documented for the host's SMTP and access logs or for the `support@` mailbox.

### Release

- Accounts are live: the S-03 go-live checks are ticked (`context/archive/2026-11-22-account-registration-login/plan.md:457-460`), and the latest manual deploy succeeded on 2027-01-02.
- Deploy is a manual workflow. Without a migration, rollback has no schema concern. Rolling the code back also restores the old legal text, so the two stay consistent.

## Code References

- `api/auth-store.js:60-100` - user and session writes; place for a delete method
- `api/auth-service.js:194-234` - login and logout: password check, limits, `clearSession`
- `api/auth-routes.js:19-28`, `:90-144` - route table, CSRF guard, cookie handling
- `api/results-routes.js:43-98` - same-user check and its order
- `api/scripts/set-admin.js:18-47` - last-admin rule and lock order
- `api/test/support/fake-auth-store.js` - needs a delete method that also drops sessions and tokens; the results fake is a separate object and does not cascade
- `src/app/auth/auth-state.ts`, `src/app/auth/auth-api.ts` - client state and calls
- `src/app/results-api.ts:53` - how `X-Quiz-User` is sent
- `src/app/admin/quiz-editor/publish-panel.ts:68-135` - inline confirmation with focus handling

## Architecture Insights

- Each API area has routes (HTTP only), a service (logic, injected dependencies) and a store (SQL only). Tests drive the service with fakes; `*.db.test.js` covers the SQL.
- Only the auth routes can write the session cookie. This is the strongest argument for placing the endpoint under `/api/auth/`.
- Access follows the session; `X-Quiz-User` is a safety check, not authentication (`api/README.md:78`).

## Historical Context (from prior changes)

- **Supported:** S-03 chose cascading keys with S-07 in mind (`context/archive/2026-11-22-account-registration-login/research.md:59`); S-04 kept the pattern for results (`context/archive/2026-11-29-save-quiz-result/research.md:222`).
- **Supported:** S-03 left changing the password or email while logged in out of scope (`plan-brief.md:40`), so no step-up check exists to copy.
- **Contradicted:** S-04 describes S-07 as "Account deletion and data export" (`plan.md:59`). The current roadmap gives S-07 deletion only; S-08 is the PNG export.
- **Still open from S-04:** switching accounts between tabs was not tried in a real browser, according to the PR 12 description.
- **Lessons:** `context/foundation/lessons.md` has one rule, about testing migrations locally. It applies only if the plan adds a migration.

Documents to update when S-07 ships: `CLAUDE.md` ("Account deletion (S-07) … not implemented"), `api/README.md:43-63` (endpoints, CSRF, limits), and `context/foundation/roadmap.md:52,204,230`. `prd.md` "Access Control" changes only if an admin rule is decided.

## Related Research

- `context/archive/2026-11-22-account-registration-login/research.md`
- `context/archive/2026-11-29-save-quiz-result/research.md`
- `context/archive/2027-01-01-admin-quiz-management/research.md`

## Open Questions

Decisions for the owner, to settle in `/10x-plan`. No inspected document answers them.

1. **How does the user confirm?** Re-entering the password protects against an unlocked device or a stolen session, at the cost of a limit and a new error case. An inline confirmation alone matches today's pattern for results but guards an irreversible action less.
2. **What about admins?** Refuse only the last admin (consistent with `set-admin.js`), refuse every admin until the role is revoked, or allow it. Refusing needs a clear message and a way out, because the privacy policy promises deletion to everyone.
3. **Is a confirmation mail sent?** It would alert an owner whose account was deleted by someone else, but it uses the address right after deletion and needs a new template. Only three mail types exist today (`api/mail-templates.js`).
4. **Does `TERMS_VERSION` go up?** S-04 raised it; the account role (S-05) did not. Deletion adds a user right rather than a new use of data, but this is the owner's call.

To verify in production: whether the host passes the DELETE method, if the plan uses it. A POST avoids the question.
