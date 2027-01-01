---
date: 2027-01-01T18:27:30+01:00
researcher: Dawid Wozniak
git_commit: ed58ce9c98fb7a51836131a860fe1fd24374930d
branch: s-05-close-plan
repository: demokratia-pl-quiz
topic: 'Audyt UI widoku /quiz/:id pod motyw „Szlak” (jasny i ciemny) z przełącznikiem'
tags: [research, codebase, quiz-run, design-tokens, dark-mode, theme-switch]
status: complete
last_updated: 2027-01-01
last_updated_by: Dawid Wozniak
---

# Research: audyt UI widoku `/quiz/:id` pod motyw „Szlak”

Metadane (data, autor, commit, gałąź) są w nagłówku. W chwili audytu niezacommitowany był tylko `change.md` tej zmiany; pliki w `src/` odpowiadały commitowi z nagłówka.

## Research Question

Co w widoku `/quiz/:id` i w jego źródle stylów trzeba naprawić, zanim wejdzie motyw „Szlak” (jasny, ciemny, przełącznik z zapamiętaniem)? Audyt w obie strony według skilla `10x-ui`: źródło → widoki oraz widok → źródło. Wejście: paleta, decyzje i pięciu kandydatów z `change.md`.

## Summary

- Kolory są w dobrym stanie: skan nie znalazł literałów kolorów w `quiz-run.html` ani `quiz-run.scss`. Zmiana palety to praca w jednym pliku, `src/styles.scss:1-29`.
- Wszyscy kandydaci z `change.md` potwierdzeni, z jednym doprecyzowaniem: nawigacja między pytaniami zachowuje fokus; gubi go dopiero przejście do wyniku.
- Nowe ustalenie: ekran błędu wczytania skleja dwa linki („Spróbuj ponownieWróć do listy”) i proponuje ponowienie także dla quizu, który nie istnieje.
- Przełącznik nie zadziała na obecnych tokenach: wartości ciemne żyją tylko w `@media (prefers-color-scheme: dark)` (`src/styles.scss:15`), więc nie da się wymusić motywu wbrew systemowi.
- Zapamiętywanie motywu koliduje z punktem 6 polityki prywatności (`src/app/legal/privacy-policy/privacy-policy.html:114-115`). To ograniczenie dla planu, nie zarzut.

## Charges

| #   | Kategoria                 | Zarzut                                                                        | Dowód                                                                                                                                                                                           | Skutek dla użytkownika                                                                                                                           | Kierunek naprawy                                                                                     |
| --- | ------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1   | Brak wspólnego komponentu | Wiersz wyniku ze słupkiem istnieje w dwóch kopiach                            | SCSS: `src/app/quiz-run/quiz-run.scss:25-47,132-144` i `src/app/my-results/saved-result.scss:1-37`; HTML: `src/app/quiz-run/quiz-run.html:24-49` i `src/app/my-results/saved-result.html:42-67` | Ten sam wynik wyglądałby inaczej zaraz po quizie i po otwarciu z „Moje wyniki”                                                                   | Jeden komponent wyniku partii, używany w obu widokach                                                |
| 2   | Brak tokenów              | Kontrolki nie mają własnych tokenów obramowania, fokusu, najechania i blokady | `src/styles.scss:100,110,114,119,161`                                                                                                                                                           | Granice odpowiedzi są ledwo widoczne (1,38:1 jasny, 1,33:1 ciemny), a zablokowane „Pokaż wynik” jest mało czytelne (2,27:1 i 2,69:1)             | `--border-strong`, `--accent-hover`, `--ring` oraz tokeny stanu zablokowanego zamiast `opacity: 0.5` |
| 3   | Brak tokenów              | Motyw ciemny jest niepełny i nie da się go wymusić                            | brak `color-scheme` w `src/`; wartości ciemne tylko w `src/styles.scss:15-29`                                                                                                                   | W ciemnym motywie pole zgody świeci na biało, a przełącznik motywu nic by nie zmienił                                                            | `color-scheme` i wartości motywu dostępne także poza `@media`                                        |
| 4   | Brak tokenów              | Odstępy, promienie i pismo są wpisywane per plik                              | 38 wymiarów (17 różnych) w `src/app/quiz-run/quiz-run.scss`; własny `h1` w `quiz-run.scss:1-5` obok `src/styles.scss:52-55`                                                                     | Nagłówki i odstępy różnią się między ekranami bez powodu, a motyw trzeba by poprawiać plik po pliku                                              | Krótka skala odstępów, promieni i pisma w `:root`                                                    |
| 5   | Przypadkowa architektura  | Przejścia między stanami widoku nie są zaprojektowane                         | wynik: `src/app/quiz-run/quiz-run.ts` nie wywołuje `focus()`; błąd: `quiz-run.html:1-6`; ładowanie: `quiz-run.html:253`                                                                         | Po „Pokaż wynik” osoba z klawiaturą lub czytnikiem ląduje na początku strony bez komunikatu; zły link daje sklejone linki i bezcelowe ponawianie | Fokus na nagłówek wyniku, osobny stan „nie ma takiego quizu”, stan ładowania z `role="status"`       |

### Odłożone

- **Forma męska** („Odpowiedziałeś”, `quiz-run.html:18,44` i `saved-result.html:33,62`): zmiana treści, nie wyglądu. Warto zrobić ją przy okazji zarzutu 1, bo jeden z tych tekstów trafi do wspólnego komponentu; decyzja w planie.
- **Blok „Źródło”** powtórzony w `quiz-run.html:174-186`, `quiz-run.html:83-95` i `src/app/admin/quiz-preview/quiz-preview.html`: wygląda spójnie i nie blokuje motywu. Kandydat na później.
- **Ekrany panelu admina:** dostają nowe wartości tokenów, ale ich układ jest poza zakresem jednego widoku.

## Detailed Findings

### Źródło → widoki

- Tokeny: 11 zmiennych w `src/styles.scss:2-12`, nadpisanych w `:16-28`. Każda jest czytana co najmniej raz w plikach `.scss` w `src/`, więc nie ma martwych tokenów.
- Komponenty współdzielone: brak komponentów Angulara do wyglądu. Wspólne są klasy globalne z `src/styles.scss`, między innymi `.button`, `.card`, `.notice`, `.field`, `.meta`, `.lead`.
- `.button` występuje w 12 szablonach, `.card` w 8, a `.notice` w 15 (liczone po atrybucie `class` w plikach `.html` w `src/app`). Zmiana tych klas jest więc zmianą w całej aplikacji.
- `.results`, `.row`, `.value` i `.bar` są zdefiniowane osobno w `quiz-run.scss` i `saved-result.scss`. Porównanie wskazanych zakresów SCSS dało tylko różnicę jednej pustej linii; w HTML różnią się `data-testid` i czas czasownika („nie ma” / „nie miała”).
- Reguły dla agentów: `CLAUDE.md` nie zawiera zasad UI. Nie ma też lintera stylów ani Playwrighta w `package.json`; jedynym formaterem jest Prettier.

### Widok → źródło

- Kolory: 0 literałów w `quiz-run.html` i `quiz-run.scss`. To punkt odniesienia dla skanu po każdej fazie.
- Wymiary: 38 literałów w `quiz-run.scss`, w tym 5 różnych rozmiarów pisma (1.5, 1.4, 1.2, 0.9 i 0.85rem).
- W całej aplikacji jest 5 różnych promieni: 0.25, 0.5, 0.6 i 0.75rem oraz 999px.
- Motyw trasy ma dwa naturalne miejsca: postęp, dziś sam tekst (`quiz-run.html:172`), i słupek wyniku (`quiz-run.html:34-40`).

### Macierz stanów dziś

| Stan          | Jak jest                                                                                                        | Gdzie                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| default       | klasy globalne i tokeny                                                                                         | `quiz-run.html:167-245`                           |
| hover         | przyciski: tylko kolor obramowania; na `.primary` i `.selected` bez zmiany, bo obramowanie już ma kolor akcentu | `src/styles.scss:109-111,123-128`                 |
| focus-visible | `.button`, pola i `summary` mają obrys 3px w `--accent`; zwykłe linki i `button.link` mają obrys przeglądarki   | `src/styles.scss:113,136,167`, `quiz-run.scss:79` |
| disabled      | `opacity: 0.5` na całym przycisku                                                                               | `src/styles.scss:118-121`                         |
| error         | `.notice.error` z `role="alert"` dla wczytania, wysłania i zapisu                                               | `quiz-run.html:2,160,243`                         |
| empty         | quiz bez pytań ma komunikat i link; API zwraca dla niego 404, więc w praktyce użytkownik widzi stan błędu       | `quiz-run.html:247-250`, `api/quiz-data.js:47`    |
| loading       | akapit „Ładowanie…” bez `role="status"`; wysyłanie tylko blokuje przyciski, bez zmiany napisu                   | `quiz-run.html:253,228`                           |

### Sprawdzone w działającej aplikacji

Warunki: lokalna aplikacja z danymi quizu 101, bez logowania, szerokość 390px, emulowany motyw ciemny.

- Po odpowiedzi fokus zostaje na tym samym przycisku, a licznik przechodzi na „Pytanie 2 z 20”. Ogłaszany jest licznik (`aria-live`, `quiz-run.html:172`), nie treść pytania.
- Po „Pokaż wynik” `document.activeElement` to `BODY`, a na stronie wyniku nie ma elementu z `aria-live` ani `role="status"`.
- Strona wyniku miała 4833px wysokości przy zwiniętych szczegółach, a lista partii kończyła się na 1295px.
- `/quiz/999` (API: 404) pokazuje „Nie udało się wczytać quizu.” i sklejone „Spróbuj ponownieWróć do listy”. Przyczyna: Angular usuwa biały znak między elementami; ten sam efekt opisuje komentarz w `quiz-run.scss:106`.
- Obliczony `color-scheme` strony to `normal`. Białe pole wyboru w ciemnym motywie widać na `/rejestracja`; panel zapisu wyniku używa tej samej klasy `.field.checkbox` (`quiz-run.html:121`).

### Przełącznik motywu

- Miejsce: nagłówek w `src/app/app.html`. Nawigacja `.account` pojawia się dopiero po odpowiedzi API (`auth.ready()`), a `src/app/app.spec.ts` sprawdza jej brak przed odpowiedzią i dokładną listę linków. Przełącznik powinien więc być poza nią.
- Motyw przed pierwszym rysowaniem: `src/index.html` nie ma skryptów, a Angular startuje po wczytaniu paczki. Żeby nie mignął zły motyw, wybór trzeba odczytać krótkim skryptem w `index.html`. W `deploy/vhpl/.htaccess` nie ma nagłówka CSP, który by go blokował; nagłówków ustawianych przez hosting nie sprawdzałem.
- Testy zapisu: `watchStorageWrites()` działa w 7 plikach spec, a `quiz-run.spec.ts:84` ma własnego szpiega na `setItem`. Oba liczą zapisy, nie odczyty. Zapis motywu tylko po kliknięciu przełącznika ich nie naruszy.
- Komentarze o braku zapisu w przeglądarce (`src/app/auth/auth-state.ts:8-11` i opis klasy w `quiz-run.ts`) dotyczą sesji i odpowiedzi. Pozostają prawdziwe, jeśli zapisujemy tylko nazwę motywu.

### Polityka prywatności i wersja regulaminu

- Tekst do zmiany: `privacy-policy.html:114-115`. `CLAUDE.md` każe ustawić wtedy `LEGAL_REVIEWED` na `false`; `scripts/check-go-live.mjs` odrzuca wdrożenie, dopóki nie wróci `true`.
- `TERMS_VERSION` podnosi się, gdy użytkownicy muszą zaakceptować tekst ponownie (`src/app/legal/legal.config.ts:5-6`), równocześnie w `api/auth-config.js:31`; pilnuje tego `api/test/legal-config.test.js:19`.
- Skutek podniesienia: zapis wyniku ze strony otwartej przed wdrożeniem dostaje 409 `consent_outdated` (`api/results-service.js:61`). Istniejące konta nie są proszone o ponowną akceptację: w plikach `api/*.js` wersja z konta jest tylko zapisywana przy rejestracji (`api/auth-store.js:29-33`).
- Precedens: dopisanie roli konta do polityki w commicie `4a9e79b` zmieniło datę obowiązywania, a wersja została „2”.

## Code References

- `src/styles.scss:1-29` – wartości tokenów, jasne i ciemne
- `src/styles.scss:96-134` – `.button` i jej stany
- `src/app/quiz-run/quiz-run.html:1-6` – błąd wczytania ze sklejonymi linkami
- `src/app/quiz-run/quiz-run.html:22-51` – lista wyników
- `src/app/quiz-run/quiz-run.html:167-245` – ekran pytania
- `src/app/my-results/saved-result.html:42-67` – druga kopia wiersza wyniku
- `src/app/app.html` i `src/index.html` – miejsca na przełącznik i wczesny odczyt motywu

## Architecture Insights

- Kontrakt „istniejący system” jest właściwy: jedno źródło wartości, nazwy według roli, widok bez literałów kolorów. Brakuje drugiej połowy, czyli komponentów do importu.
- Funkcja CSS `light-dark()` razem z `color-scheme` pozwoliłaby zapisać każdy token raz i przełączać motyw jedną właściwością. To jednocześnie usuwa przyczynę zarzutu 3. Zgodność z wymaganiem PRD o dwóch ostatnich wersjach przeglądarek i przejście przez build Angulara trzeba potwierdzić w planie; nie sprawdzałem tego.

## Historical Context (from prior changes)

- `context/archive/2026-11-22-account-registration-login/plan.md:273` ustalił obrys fokusu `3px solid var(--accent)` i minimalną wysokość 2.75rem. Wysokość warto zachować; kolor obrysu zastępuje nowy `--ring`.
- `context/archive/2026-11-21-result-position-justification/plan.md:199` wymaga obsługi szczegółów wyniku klawiaturą oraz czytelności w obu motywach. Ma to przetrwać zmianę.
- `context/changes/admin-quiz-management/plan.md:326` wymaga, by edytor admina działał w obu motywach, więc po zmianie tokenów trzeba go obejrzeć.

## Related Research

Nie dotyczy: poza tym dokumentem nie szukałem wcześniejszych badań wyglądu; przeszukanie `context/` po słowach o motywie, kontraście i fokusie dało tylko plany wymienione wyżej.

## Open Questions

Do rozstrzygnięcia w `/10x-plan`:

1. Czy podnieść `TERMS_VERSION`? Precedens z `4a9e79b` i treść zmiany (ustawienie wyglądu, bez danych osobowych) przemawiają za pozostawieniem „2”; decyduje właściciel.
2. `light-dark()` czy atrybut na `<html>` z powtórzonymi wartościami?
3. Gdzie ma żyć kitchen sink z siedmioma stanami? W repo nie ma Playwrighta ani Storybooka, a stany `QuizRun` są wewnętrzne.
4. Czy poprawić formę „Odpowiedziałeś” w tej zmianie?

Nie sprawdzono na ekranie: panelu zapisu wyniku po zalogowaniu (stany zgody, zapisywania i zapisania). Oceniony z kodu; trzeba go obejrzeć w fazie stanów.
