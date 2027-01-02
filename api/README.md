# API (cPanel Node.js App)

CommonJS Node API started by Passenger via `app.js`. The database is MariaDB/MySQL; nothing connects at startup, so `/api/health` works without a database and `/api/health/db` reports connectivity.

## Environment variables

| Variable      | Required | Notes                                                                                                                           |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DB_HOST`     | no       | defaults to `localhost`                                                                                                         |
| `DB_USER`     | yes      |                                                                                                                                 |
| `DB_PASSWORD` | yes      | never commit this value                                                                                                         |
| `DB_NAME`     | yes      |                                                                                                                                 |
| `CORS_ORIGIN` | no       | development only: set to `http://localhost:4200` so `ng serve` can call the API; never set it in production (same origin there) |

Account mail and cookies (all optional at startup; the quiz works without them, mail sending fails closed with a logged code when they are missing):

| Variable                | Required for | Notes                                                                                                                                                                  |
| ----------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SMTP_HOST`             | sending mail | host SMTP server                                                                                                                                                       |
| `SMTP_PORT`             | sending mail | `465` = implicit TLS, anything else (e.g. `587`) = mandatory STARTTLS                                                                                                  |
| `SMTP_USER`             | sending mail | expected to be the sender mailbox's own login                                                                                                                          |
| `SMTP_PASSWORD`         | sending mail | never commit this value                                                                                                                                                |
| `MAIL_FROM`             | sending mail | sender address, `support@quiz.demokratia.pl`                                                                                                                           |
| `PUBLIC_BASE_URL`       | sending mail | origin used in mail links, e.g. `https://quiz.demokratia.pl`; must be `https` (never taken from the request's `Host` header)                                           |
| `AUTH_INSECURE_COOKIES` | no           | development only: set to `1` for plain-http localhost (cookie `sid` without `Secure`, and `http://localhost...` allowed in `PUBLIC_BASE_URL`); never set in production |
| `MAIL_TRANSPORT`        | no           | development only: `console` prints each mail (including its secret link) instead of sending it; never set in production                                                |

Missing variables are reported by name only, never by value.

## Endpoints

| Method and path                     | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`, `/api/health/db` | liveness; database connectivity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `GET /api/quizzes`                  | list of published quizzes (`id`, `title`, `description`, `isSample`, `questionCount`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/quizzes/:id`              | questions with their source, parties and `minAnswered`; no weights or party stances                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /api/quizzes/:id/result`      | body `{"answers":[{"questionId":1,"answer":"za"}]}` (`za`, `przeciw`, `wstrzymuje`; skipped questions are omitted); returns `answered`, `total`, agreement per party (`parties`) and, for every question of the quiz (skipped ones too), `questions: [{id, positions: [{partyId, stance, justification, source: {label, url, date}}]}]`: each party's stance, in quiz order and party-id order, never score order. A party without a stance is absent from `positions`; `justification` and `source.url` can be `null`. Stances appear only here, after answering. 400 `invalid_request`, 413 `payload_too_large`, 422 `insufficient_answers` (fewer than half answered), 503 with a short code |

Answers are scored statelessly: they are never written to the database or logged, and they only travel in the POST body, never in a URL.

## Accounts (`/api/auth/*`)

Optional accounts: register with email and password, verify the address by mail, log in, log out, reset a forgotten password. The quiz endpoints above never use accounts or sessions; only `/api/auth/*`, `/api/results` and `/api/admin/*` (below) do. All responses are `Cache-Control: no-store`; all request bodies are JSON (`Content-Type: application/json`, at most 16 KiB).

| Method and path                      | Body                                  | Result                                                                                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/register`            | `{email, password, acceptTerms:true}` | always `202 {"status":"ok"}` for a well-formed request (new, existing and pending emails look the same; the mail differs). 422 `invalid_email`, `terms_required`, `invalid_password` (+ `reason`: `too_short`, `too_long`, `too_common`) |
| `POST /api/auth/verify-email`        | `{token}`                             | `200`, or `400 invalid_token` (single use, 24 h)                                                                                                                                                                                         |
| `POST /api/auth/resend-verification` | `{email}`                             | always `202` for a well-formed request                                                                                                                                                                                                   |
| `POST /api/auth/login`               | `{email, password}`                   | `200 {"user":{id,email,role}}` + session cookie; `401 invalid_credentials` (unknown email and wrong password are identical); `403 email_not_verified` (only after a correct password)                                                    |
| `POST /api/auth/logout`              | `{}`                                  | `200`, session deleted, cookie cleared                                                                                                                                                                                                   |
| `GET /api/auth/me`                   | -                                     | `200 {"user":{id,email,role}}` or `200 {"user":null}` (anonymous is not an error)                                                                                                                                                        |
| `POST /api/auth/forgot-password`     | `{email}`                             | always `202`; a reset mail goes only to verified accounts                                                                                                                                                                                |
| `POST /api/auth/reset-password`      | `{token, password}`                   | `200` (all sessions of the user are ended), `400 invalid_token` (single use, 1 h), `422 invalid_password`                                                                                                                                |
| `POST /api/auth/delete-account`      | `{password}`                          | `200`, account deleted, cookie cleared; `401 unauthenticated` (no valid session), `409 account_changed` (`X-Quiz-User`, see below), `403 wrong_password`, `409 last_admin`                                                               |

Common errors: `400 invalid_request`, `403 csrf_rejected`, `413 payload_too_large`, `429 rate_limited`, `503 unavailable`. Anything else under `/api/auth/` is `404`.

- **Deleting an account:** the logged-in user deletes only their own account and must send the password again. It happens at once and cannot be undone: one `DELETE` on `users` also removes the sessions, email tokens and saved results (`ON DELETE CASCADE`). The request must carry `X-Quiz-User: <id>`, as for `/api/results`, so an old tab cannot delete an account someone else has logged in to since. The only remaining admin is refused (`last_admin`). One confirmation mail goes out after the response; a mail failure or an empty mail budget does not change the result. After a `503` or a lost connection the account may already be gone.
- **Session:** an opaque random id in the cookie `__Host-sid` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`); only its SHA-256 is stored in `sessions`. Idle timeout 30 min, absolute 8 h, a new session at every login. Tunables: `auth-config.js`.
- **CSRF:** every POST must be same-origin: `Sec-Fetch-Site: same-origin`, or (when the header is absent) an `Origin` naming this host. Otherwise `403 csrf_rejected` before the body is read.
- **Email matching:** the `users.email` column ignores case and accents, so `auth-service.js` accepts only an exact match of the normalised address, and mails go to the stored address. An address that differs from an existing one only by accents cannot be registered; the answer is the usual `202`, without a mail.
- **Passwords:** 10 to 128 characters, no composition rules, a bundled list of common passwords is refused (`data/common-passwords.txt`), hashed with scrypt N=2^15, r=8, p=3 (`node scripts/measure-scrypt.js` times it on the machine at hand).
- **Privacy:** nothing logs an email, a password, a token or a request body; errors log a short code only (for example `auth request failed: ECONNREFUSED`); a missing or invalid mail setting logs `auth mail failed: MISSING_CONFIG: <NAMES>` (variable names only, never values). Mail links carry the token in the URL fragment (`/weryfikacja#token=...`, `/reset-hasla#token=...`), so it never reaches server logs. Client addresses are used only as in-memory rate-limit keys and are never stored.
- **Limits** (in memory, reset by a restart): 5 failed logins per email per 15 min, 30 logins per client address per 10 min, 5 password attempts per user per 15 min when deleting the account (counted apart from logins), 3 mails per email and 10 per client address per hour, 200 mails per hour overall (the host allows 250).

## Saved results (`/api/results`)

A logged-in user can save a quiz result, list their saved results, open one and delete it. Only the owner ever sees a saved result. The session is the same as for `/api/auth/me` (`auth.currentUser(req)`); the quiz endpoints above still never use it. All responses are `Cache-Control: no-store`; the save body is JSON (at most 16 KiB).

| Method and path           | Body                                                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/results`       | `{quizId, answers:[{questionId, answer}], consent:true, consentVersion}` | `201 {"result": SavedResult}`. The server recomputes the result from the answers (same formula as `POST /api/quizzes/:id/result`) and stores only the party percents. 422 `consent_required`, 409 `consent_outdated` (`consentVersion` is not the current `TERMS_VERSION`), 400 `invalid_request`, 404 (unknown quiz), 422 `insufficient_answers` (+ `answered`, `total`, `minAnswered`), 429 `rate_limited` |
| `GET /api/results`        | -                                                                        | `200 {"results": SavedResult[]}`, newest first                                                                                                                                                                                                                                                                                                                                                               |
| `GET /api/results/:id`    | -                                                                        | `200 {"result": SavedResult}`, or `404` when it is missing, expired or someone else's (indistinguishable)                                                                                                                                                                                                                                                                                                    |
| `DELETE /api/results/:id` | -                                                                        | `200 {"status":"ok"}`, or `404` as above                                                                                                                                                                                                                                                                                                                                                                     |

`SavedResult` is `{id, quizId, quizTitle, savedAt (ISO 8601), answered, total, parties: [{id, name, percent (integer or null = no data), counted}]}`, parties in result order. Common errors: `401 unauthenticated` (no valid session), `409 account_changed` (see below), `403 csrf_rejected` (POST and DELETE must be same-origin, as for `/api/auth`), `413 payload_too_large`, `503 unavailable`. Checks run in this order: route, same-origin, logged in, same user, body. Anything else under `/api/results` is `404`.

- **Same user:** POST and DELETE must carry `X-Quiz-User: <id>`, the user the page is showing. Tabs share one session cookie, so when it names anyone but the logged-in user (or is missing) the answer is `409 account_changed` and nothing is saved or deleted. It is a safety check, not authentication: access always follows the session.
- **Consent:** saving needs `consent: true` (explicit consent, RODO Art. 9: a result may reveal political views) and `consentVersion`, the policy version the page showed; each row records it. Withdrawing consent = deleting the result.
- **What is stored** (`saved_results`, migration `0012`): user id, quiz id and title, answered/total, the party snapshot as JSON text, consent version, save time. Never the answers. No foreign key to quizzes or parties, so a saved result survives content changes; deleting the user deletes their results (`ON DELETE CASCADE`).
- **Retention:** a result older than 365 days is never returned (reads filter by age on the database clock) and is purged by housekeeping that runs at most hourly, triggered by results requests, registrations and logins. Each user keeps the 10 newest results per quiz (newest = highest id); saving an 11th deletes the oldest of that quiz in the same transaction.
- **Limits** (in memory, reset by a restart): 30 saves per user per hour. Tunables: `results-config.js`.
- **Privacy:** nothing logs an answer, an email or a body; errors log a short code only (`results request failed: ECONNREFUSED`).

## Admin panel (`/api/admin/*`)

For accounts with the role `admin`, which is read on every request, so revoking it works at once. All responses are `Cache-Control: no-store`; bodies are JSON (at most 512 KiB).

| Method and path                                               | Body                                             | Result                                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `GET /api/admin/quizzes`                                      | -                                                | `200 {"quizzes": [{id, title, published, questionCount, partyCount, updatedAt}]}`, drafts included                  |
| `GET /api/admin/parties`                                      | -                                                | `200 {"parties": [{id, name}]}`                                                                                     |
| `GET /api/admin/quizzes/:id`                                  | -                                                | `200 {"quiz": AdminQuiz}` or `404`                                                                                  |
| `POST /api/admin/quizzes`                                     | `{title, description, partyIds, questions}`      | `201 {"quiz": AdminQuiz}`, a draft                                                                                  |
| `POST /api/admin/quizzes/:id`                                 | the same plus `version` and `removedQuestionIds` | `200 {"quiz": AdminQuiz}`; saves the whole quiz or nothing                                                          |
| `POST /api/admin/quizzes/:id/publish` and `/unpublish`        | `{version}`                                      | `200 {"quiz": AdminQuiz}`                                                                                           |
| `GET /api/admin/quizzes/:id/positions`                        | -                                                | `200 {"quiz": AdminQuiz, "parties": [{id, name}], "positions": [Position]}`, only the parties of the quiz; or `404` |
| `POST /api/admin/quizzes/:id/questions/:questionId/positions` | `{version, positions, removedPartyIds}`          | the same as above; saves all stances of one question or nothing                                                     |
| `POST /api/admin/parties`                                     | `{name}`                                         | `201 {"party": {id, name}}`                                                                                         |
| `POST /api/admin/parties/:id`                                 | `{name}`                                         | `200 {"party": {id, name}}`, or `404`                                                                               |

A question is `{id (null = new), text, weight, source: {label, url, date}}`; array order is quiz order. `AdminQuiz` adds `id`, `published`, `version`, `updatedAt`, `stanceCount` per question and `problems` (why it cannot be published).

A `Position` is `{questionId, partyId, stance, justification, source: {label, url, date}}`, sent without `questionId`. `stance` is `za`, `przeciw` or `wstrzymuje`; a party without a stance has no entry.

Errors: `401 unauthenticated`, `403 forbidden` (no role) or `csrf_rejected`, `409 account_changed` (POST must carry `X-Quiz-User`, as for `/api/results`), `409 quiz_changed` (`version` is not the current one), `422 invalid_quiz` with `errors: [{path, reason}]`, `422 quiz_published`, `422 not_publishable` or `last_stance` with `problems`, `422 invalid_party` with `errors` (the name is `required`, `too_long` or `duplicate`), `400 invalid_request`, `413 payload_too_large`, `429 rate_limited` (120 writes per user per hour), `503 unavailable`.

- **Publication rule** (`quiz-rules.js`): at least 8 questions and 2 parties, each question has a stance of at least one party of the quiz, and each party has a stance on at least one question. In a published quiz the questions and parties are fixed; text, sources, weights, order and stances can change. A draft is `404` on every public endpoint.
- **Saving keeps stances.** Questions are updated by id. Only questions named in `removedQuestionIds` are deleted, together with their stances; a stored question that is neither sent nor named makes the save fail.
- **Saving stances.** A stored stance that is neither sent nor named in `removedPartyIds` makes the save fail. In a published quiz the last stance of a question or of a party cannot be removed (`last_stance`). An error path such as `positions.2.source.url` counts the positions that were sent.
- **The admin enters the finished stance.** The API does not know the vote counts and does not check the majority rule (`content/README.md`).
- **Renaming a party** shows in every quiz at once; saved results keep the old name.
- **Not possible here:** deleting a quiz or a party, managing roles.

### Granting the admin role

Only `scripts/set-admin.js` changes a role. It takes the numeric account id, never an email; the person finds it at `/api/auth/me` when logged in. It refuses an account without a verified email and refuses to revoke the last admin. Deleting an account follows the same rule: the last admin cannot delete theirs before someone else has the role.

- **Production:** run the GitHub workflow "Set admin role (manual)" (`.github/workflows/set-admin.yml`) with `grant` or `revoke` and the id. Anyone who may run workflows in this repository can use it, and its log is public. Before granting the role, have the person reset their password at `/zapomniane-haslo`.
- **Locally:** `node scripts/set-admin.js grant <user-id>`, with `DB_*` set and the migrations applied.

## Quiz content

Once a quiz is live, the database is the source of truth and corrections are made in the admin panel. The JSON generator is for new quizzes only: `migrations/0008_seed_real_quiz.sql` is built from `content/quizzes/sejm-x-kadencja.json` (format, validator and commands: `content/README.md`). It deletes the fictional sample quiz seeded by `migrations/0007_seed_sample_quiz.sql` (`is_sample = 1`) and inserts the real one. Never edit an applied migration, and never generate a second one for a quiz that is already in the database: its ids are taken, so it would fail.

## Running locally

Point the variables at any local MySQL/MariaDB you already have (this README does not prescribe how to install one), then:

```bash
cd api
npm install
export DB_HOST=localhost DB_USER=... DB_PASSWORD=... DB_NAME=...
node migrate.js      # applies pending migrations; prints "no pending migrations" when up to date
node app.js          # listens on PORT or 3000
curl http://localhost:3000/api/health/db
```

`npm run migrate` is the same as `node migrate.js`.

Together with the Angular app (`npm start` in the repository root), the browser talks to `http://localhost:4200` only: `ng serve` forwards `/api/**` to this API on port 3000 (`src/proxy.conf.json`), so development is same-origin like production and `CORS_ORIGIN` is no longer needed. To try accounts locally, start the API with the dev-only variables (PowerShell):

```powershell
$env:AUTH_INSECURE_COOKIES = "1"; $env:MAIL_TRANSPORT = "console"; $env:PUBLIC_BASE_URL = "http://localhost:4200"; node app.js
```

Mails are then printed in this terminal, including their links (copy the link into the browser). Restart `ng serve` after changing `src/proxy.conf.json`.

## Testing

```bash
cd api
npm test             # node --test: runs every file in api/test/
```

Tests use the Node.js built-in runner (`node:test` with `node:assert/strict`), so there are no test dependencies to install. They need no database and no `DB_*` variables. From the repository root, `npm run test:api` runs the same thing and `npm test` runs it after the app tests.

The `test/*.db.test.js` files are opt-in because they run real SQL. They are skipped unless `AUTH_DB_TEST=1`, and they refuse to run unless `DB_NAME` contains `test` or `scratch`, because they apply the migrations and delete every user. `npm run test:db` runs them one file at a time; CI runs them on MariaDB for every pull request. In PowerShell, with `DB_*` pointing at a scratch database:

```powershell
$env:AUTH_DB_TEST = "1"; npm run test:db
```

## Migrations

- Files live in `api/migrations/NNNN_name.sql` and are applied in ascending filename order. Applied names are stored in `schema_migrations`.
- To add one: take the next number (for example `0008_create_something.sql`) and put exactly one DDL statement in it. MySQL DDL commits implicitly and the runner cannot roll it back, so a file with several statements can fail half-applied.
- Seed files contain data statements only (plain `INSERT`s inside one transaction, so an error aborts the file and closing the connection rolls it back), so several statements per file are fine there; DDL files keep exactly one.
- A file is recorded only after it runs successfully. The first failure stops the run with a non-zero exit code and later files are not attempted.
- Make DDL repeatable (`CREATE TABLE IF NOT EXISTS`, MariaDB's `ADD COLUMN IF NOT EXISTS`): a run cut off before its file is recorded executes that file again.
- The deploy applies migrations before it copies the new code.
- Migrations must be backward-compatible: the previous app version may still be running against the new schema during a deploy.
- **Rolling back past the admin panel shows drafts.** Code from before migrations 0013 to 0015 ignores `published`, so drafts with questions become public. Look for such drafts in the panel before a rollback that far.
- **The deploy's smoke check expects at least one published quiz.** With the only quiz unpublished it fails, although the deploy itself is already finished.
- Never commit the DB password or any other secret; set `DB_*` through the environment only.
