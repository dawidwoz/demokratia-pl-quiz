# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

"Z kim mi po drodze" (npm name `z-kim-mi-po-drodze`) is a Polish-language voter quiz that computes a user's agreement with parties from actual Sejm votes. As of 2027-01-02 the anonymous flow (US-01, change S-01), the result justification (S-02), accounts (S-03), saved results (S-04), the admin quiz panel (S-05), party stances in it (S-06) and account deletion (S-07) exist: Angular 21 front end in `src/` (quiz list at `/`, quiz run and result at `/quiz/:id`, the result shows each party's stance with justification, source and date per question) and a Node API in `api/` (`GET /api/quizzes`, `GET /api/quizzes/:id` which hides stances, stateless `POST /api/quizzes/:id/result` which returns them; formula in `api/scoring.js`, MariaDB schema and seed in `api/migrations/`). Quiz content is real: 20 Sejm votes of the X term in `content/quizzes/sejm-x-kadencja.json`, loaded by the generated migration `0008_seed_real_quiz.sql`, which also deletes the sample quiz from `0007`; migrations reach production only with a manual deploy. Once a quiz is live the database is the source of truth and corrections are made in the panel; the JSON generator is for new quizzes only (`content/README.md`). Accounts are optional and never touch the quiz: register with email and password, verify by mail, log in and out, reset a forgotten password (`/api/auth/*` in `api/auth-routes.js`, pages at `/rejestracja`, `/logowanie`, `/weryfikacja`, `/zapomniane-haslo`, `/reset-hasla`, plus draft `/regulamin` and `/polityka-prywatnosci`; sessions are an opaque id in the `__Host-sid` cookie, details and environment variables in `api/README.md`). Accounts go live only with a deploy that passes `node scripts/check-go-live.mjs` (legal texts filled in and reviewed in `src/app/legal/legal.config.ts`) and after the cPanel mail settings are set. A logged-in user can save a result (`/api/results` in `api/results-routes.js`, table `saved_results`, pages `/moje-wyniki` and `/moje-wyniki/:id`): explicit consent at every save (RODO Art. 9), the server recomputes the result and stores only party percents, never the answers, visible to the owner only, 365 days, the 10 newest per quiz. A user deletes their own account at `/konto` (`POST /api/auth/delete-account`), entering the password again: the account, sessions, email tokens and saved results go at once and one confirmation mail follows; the last admin is refused until someone else has the role. The legal texts are at version 3 because of account deletion (owner review 2027-01-02); set `LEGAL_REVIEWED` back to `false` whenever they change. An admin manages quizzes at `/admin/quizy` (`src/app/admin/`, lazy routes; `/api/admin/*` in `api/admin-routes.js`, rules in `api/quiz-rules.js`): drafts are hidden until published, and the questions and parties of a published quiz are fixed. Stances are edited at `/admin/quizy/:id/stanowiska`, one question per save, also in a published quiz, except that the last stance of a question or a party cannot be removed there; the admin enters the finished stance and nothing checks the majority rule. Parties are added and renamed, never deleted, at `/admin/partie`. The role is granted only by `api/scripts/set-admin.js`, in production through the `set-admin.yml` workflow. Anyone who sees a result, fresh or saved, can download it as a PNG, also without an account (S-08, `src/app/ui/result-image/`): the image is drawn on a canvas in the browser in the current theme, nothing is sent to the server, and it shows the logo and every party but never the answers. Its texts are in `result-image-content.ts`; keep them in step with `party-results.html`. The look of the whole app comes from tokens in `src/styles.scss` and follows the system light or dark theme, unless the user picks one with the button in the header (`src/app/theme.ts`; the choice is the only thing kept in `localStorage`, under the key `motyw`, and "system" means no entry). Change `quiz-szlak-theme`; see "UI rules" below. For local dev `npm start` forwards `/api/**` to the API on :3000 (`src/proxy.conf.json`), so run the API with the dev-only variables from `api/README.md`; restart `ng serve` after editing `angular.json` or the proxy.

The product intent lives in `context/foundation/` (written in Polish); read it before building features:
- `@context/foundation/prd.md` — requirements FR-001…FR-011. The scoring formula is under "Business Logic" and privacy and role rules are under "Non-Functional Requirements" and "Access Control"; follow them exactly.
- `@context/foundation/tech-stack.md` — Angular is **front-end only**: the accounts/login back end lives in `api/` (since S-03, 2026-11-22; the API and the MySQL database exist since F-01/S-01) (accounts were the main schedule risk; MVP target 2026-12-06; the earlier 2026-11-04 date was dropped).
- `@context/foundation/shape-notes.md` — the discovery notes the PRD was generated from.
- Foundation docs are edited in place, never copied with dates. Change-scoped docs go in `context/changes/<change-id>/`, not `foundation/`; finished changes move to `context/archive/`.

## Commands

```bash
npm start                          # ng serve, http://localhost:4200
npx ng generate component <name>   # schematics default to SCSS and skipTests: true
npx prettier --write <files>       # no lint script; Prettier is the only formatter
npm test                           # style guard, app tests, then api tests; fails if any fails
npm run test:ui                    # style guard: no literal colours outside src/styles.scss, palette contrast, icon.svg = logo, banners in place
npm run test:app                   # app only: ng test --no-watch (Vitest + jsdom)
npm run test:api                   # api only: node --test, no database needed
npm --prefix api run test:db       # real SQL tests; needs AUTH_DB_TEST=1 and DB_* of a scratch database (see api/README.md)
node api/scripts/build-content-migration.js check content/quizzes/<slug>.json   # validate quiz content (see content/README.md)
node scripts/check-go-live.mjs     # fails while the legal texts are placeholders or unreviewed (the deploy workflow runs it)
node api/scripts/measure-scrypt.js # times password hashing; run it on the host before go-live
```

Other scripts (`build`, `watch`) are in `@package.json`.

App specs live next to the code as `src/**/*.spec.ts` (not `*.test.ts`, which would be compiled into the app build). API tests live in `api/test/*.test.js` and use `node:test` with `node:assert/strict`. `.github/workflows/test.yml` runs `npm test` on pull requests and pushes to `main`.

## UI rules

The look ("Szlak": petrol, a route line with a point) is described in `context/changes/quiz-szlak-theme/`, or in `context/archive/` once that change is archived.

- Colours, spacing, radii and type sizes are tokens in `src/styles.scss`. In views use `var(--...)`: no literal colours (`npm run test:ui` rejects them) and no sizes outside the scales. A colour is one `light-dark(light, dark)` pair, so never style a theme with `prefers-color-scheme`. The theme button sets `data-theme` on `<html>`; the script in `src/index.html` does the same before the first paint and must use the same key.
- Banners (`.notice`) go in `<app-banners>` (`src/app/ui/banners/`), directly under the page's `h1`, on the question screen above the progress line: errors first, then results of actions, then standing notes. It scrolls to a new alert or status. `npm run test:ui` rejects a `.notice` anywhere else. A message about one field stays at the field (`.field-error`, `.hint`).
- The logo is `<app-logo>` (`src/app/ui/logo/`), always next to the name as text; the parent sets its width and colour. Its shape is only in `logo-mark.ts`, which the result image draws too. After a change of the shape or of `--accent`, update `public/icon.svg` (`npm run test:ui` compares it) and remake `public/favicon.ico` and `public/apple-touch-icon.png` by hand (nothing checks them; steps in `change.md` of the change `app-logo`, "Pliki ikon").
- Look in `src/app/ui/` (`banners`, `logo`, `route-line`, `party-results`) and at the global classes (`.button`, `.card`, `.notice`, `.field`, `.badge`) before creating a new component or class.
- Stay neutral: every party looks the same. No party colours or logos, no highlighted first place, no animated results. Text addressed to the user avoids gendered forms ("Twoje odpowiedzi: 15 z 20 pytań", not "Odpowiedziałeś").
- When a screen replaces another one, move the focus to its heading (`tabindex="-1"`, see `quiz-run.ts`).
- `http://localhost:4200/dev/podglad` (development builds only) shows every state of the quiz view without the API. Add new states to `src/app/dev-preview/scenarios.ts` and check both themes, on a desktop and at 390px.

## Known issues

`npm audit` reports 2 critical / 9 high findings, all in dev/build tooling (none in production deps). They were left unfixed on purpose as of 2026-10-03; see `context/changes/bootstrap-verification/verification.md`.
<!-- BEGIN @przeprogramowani/10x-cli -->

## Zestaw narzędzi AI 10xDevs — Moduł 2, Lekcja 1

Przejdź od konfiguracji sprintu zerowego do orkiestracji projektu za pomocą **łańcucha roadmapy**:

```
(Module 1 foundation docs) -> /10x-roadmap -> backlog-ready roadmap items
```

`/10x-roadmap` jest tematem lekcji. `/10x-new` zostaje celowo wprowadzone w Module 2, Lesson 2, gdy wybrany element roadmapy staje się folderem zmiany implementacyjnej.

### Router zadań — od czego zacząć

| Skill | Użyj, gdy |
| --- | --- |
| **Roadmap (temat lekcji)** | |
| `/10x-roadmap` | Masz `context/foundation/prd.md` oraz przygotowaną bazę projektu i potrzebujesz roadmapy MVP o priorytecie pionowych przekrojów. Skill odczytuje PRD, analizuje bazę kodu, wykorzystuje dostępne dokumenty podstawowe, takie jak `tech-stack.md`, `infrastructure.md` i `deploy-plan.md`, a następnie zapisuje `context/foundation/roadmap.md`. Użyj go PRZED utworzeniem folderów dla poszczególnych zmian lub planów implementacji. |
| **W razie potrzeby uruchom ponownie etap wcześniejszy** | |
| `/10x-shape` / `/10x-prd` / `/10x-tech-stack-selector` / `/10x-bootstrapper` / `/10x-agents-md` / `/10x-infra-research` | Zestawione z Module 1, aby kontrakty podstawowe można było poprawić przed ustaleniem kolejności roadmapy. Jeśli generowanie roadmapy ujawni lukę w PRD, popraw PRD, zanim uznasz backlog za gotowy. |

### Jak łańcuch przekazuje pracę dalej

- `/10x-roadmap` łączy produkt z implementacją. Nie wybiera frameworków, nie projektuje schematów ani nie tworzy planu implementacji dla pojedynczej zmiany.
- Wynikiem jest `context/foundation/roadmap.md`: uporządkowane kamienie milowe, pionowe przekroje, ograniczone fundamenty, zależności, niewiadome, ryzyka oraz pola przekazania do backlogu.
- Elementy roadmapy powinny otrzymywać stabilne, czytelne dla ludzi identyfikatory w narzędziach backlogu. Rzeczywisty folder `context/changes/<change-id>/` zostanie utworzony w Lekcji 2 za pomocą `/10x-new`.

### Granice roadmapy

- Domyślnie stosuj pionowe przekroje: widoczne dla użytkownika rezultaty obejmujące UI, dane, logikę biznesową i integracje.
- Praca horyzontalna jest dozwolona tylko jako ograniczony element umożliwiający realizację, który wskazuje docelowy pionowy kamień milowy, jaki odblokowuje.
- Unikaj osieroconej pracy horyzontalnej, takiej jak „zbuduj całą bazę danych”, „zbuduj wszystkie endpointy API” lub „zaprojektuj cały UI” przed pierwszym przepływem widocznym dla użytkownika.
- Roadmapa nie jest estymacją kalendarzową. Nie wymyślaj dat, punktów historyjek ani prędkości sprintu, chyba że użytkownik wyraźnie poprosi o osobny artefakt planowania.

### Ścieżki podstawowe używane przez tę lekcję

- `context/foundation/prd.md` — dane wejściowe
- `context/foundation/tech-stack.md` — opcjonalne dane wejściowe
- `context/foundation/infrastructure.md` — opcjonalne dane wejściowe
- `context/deployment/deploy-plan.md` — opcjonalne dane wejściowe
- `context/foundation/roadmap.md` — dane wyjściowe
- `context/foundation/lessons.md` — powtarzające się reguły i pułapki
- `docs/reference/contract-surfaces.md` — rejestr nazw krytycznych dla działania

Skills nie mogą zapisywać do `context/archive/`. Zarchiwizowane zmiany są niezmienne; jeśli rozwiązana ścieżka docelowa zaczyna się od `context/archive/`, przerwij z komunikatem: „This change is archived. Open a new change with `/10x-new` instead.”

<!-- END @przeprogramowani/10x-cli -->
