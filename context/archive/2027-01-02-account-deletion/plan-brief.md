# Account Deletion (S-07) — Plan Brief

> Full plan: `context/changes/account-deletion/plan.md`
> Research: `context/changes/account-deletion/research.md`

## What & Why

A logged-in user gets a page where they can delete their own account with all saved results. The PRD requires it as a privacy rule, and the privacy policy already announces it as planned.

## Starting Point

Accounts and saved results are live. The database already removes sessions, tokens and results together with the user, so no migration is needed. There is no account page, no endpoint, and deletion today means writing an email.

## Desired End State

The user clicks their email in the header, reads what will be deleted, enters the password and sees "Konto zostało usunięte". All their data is gone from the database, other devices are signed out, and a confirmation mail arrives. The policy and terms describe exactly this.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Confirmation | Password again | Protects an open or stolen session; the action cannot be undone | Plan |
| Admins | All except the last one | Same rule as the role script; the panel keeps an admin | Plan |
| Mail | One confirmation after deletion | The owner learns if someone else did it | Plan |
| Legal version | Raised to 3 | Owner's choice: the changed text gets its own number | Plan |
| Notice of version 3 | Number and date only | Owner's choice | Plan |
| Place | New page `/konto`, linked from the email | Easy to find, room for later options | Plan |
| Attempt limit | Own counter, 5 per 15 minutes | Mistakes here do not block login, or the other way round | Plan |
| After deletion | Confirmation on the same page | A clear end of the operation | Plan |
| Endpoint | `POST /api/auth/delete-account` | Only the auth routes can clear the cookie; POST is proven on the host | Research |

## Scope

**In scope:**
- endpoint, last-admin protection, confirmation mail
- account page and header link
- legal texts at version 3, project documents
- release and a check in production

**Out of scope:**
- undo, data export, change of email or password
- admins deleting other accounts, a log of deletions
- a procedure for deleted accounts after a backup restore

## Architecture / Approach

Page → `AuthState` → `POST /api/auth/delete-account` → service (session, shown user, limit, password) → store (locks admins, deletes the user, cascade removes the rest). The answer clears the cookie, then the mail is sent.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Account deletion API | Tested endpoint | Deleting the wrong account or the last admin |
| 2. "Twoje konto" page | The user can do it alone | Wrong message when the answer is lost |
| 3. Legal texts and project documents | Version 3, approved | Waits for the owner's review |
| 4. Release and production check | Live and verified | None beyond a normal deploy |

**Prerequisites:** S-04 is done; a scratch MariaDB for the SQL tests (CI also runs them).
**Estimated effort:** medium; phases 1 to 3 in one pull request, then a manual deploy.

## Open Risks & Assumptions

- Phases 1 to 3 must be merged together, after the legal review. Otherwise the policy is false or deploys are blocked.
- Both documents promise notice in the service of significant changes. With only a number and date, the owner treats this change as not significant.
- Deleted data stays in the host's backups for up to 31 days, as the policy says.
- Pages open during the deploy must be refreshed before a result can be saved.

## Success Criteria (Summary)

- A user deletes the account alone and nothing of theirs is left in the database.
- Nobody can delete another account, guess the password without limit, or remove the last admin.
- The published texts match what the app does.
