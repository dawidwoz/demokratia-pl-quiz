# Motyw „Szlak” dla quizu i wyniku: plan implementacji

## Overview

Nadajemy widokowi `/quiz/:id` wygląd „Szlak” (petrol, linia z punktem jak trasa na mapie) w wersji jasnej i ciemnej, a potem dodajemy przełącznik motywu z zapamiętaniem wyboru. Przy okazji zamykamy pięć zarzutów z audytu. Praca idzie w dwóch PR-ach: fazy 1–4 (wygląd) i faza 5 (przełącznik z polityką prywatności).

## Current State Analysis

- Kolory mają jedno źródło, `src/styles.scss:1-29`, a widok quizu nie zawiera literałów kolorów. Zmiana palety to praca w jednym pliku.
- Wartości ciemne istnieją tylko w `@media (prefers-color-scheme: dark)` (`src/styles.scss:15`), więc przełącznik nie miałby czego przełączyć. Brak też `color-scheme`.
- Lista partii ze słupkami istnieje w dwóch kopiach: `quiz-run` i `my-results/saved-result`.
- Nie ma wspólnych komponentów wyglądu, lintera stylów ani narzędzia do zrzutów ekranu.
- Po pokazaniu wyniku fokus ląduje na `BODY`, a nieistniejący quiz wygląda jak awaria.

Szczegóły i dowody: `research.md`.

## Desired End State

- Pytanie pokazuje trasę z punktem na bieżącej pozycji; wynik to jedna karta z trasą dla każdej partii. Na szerokim ekranie partie i uzasadnienia stoją obok siebie.
- Aplikacja jest czytelna w obu motywach, domyślnie idzie za systemem, a przycisk w nagłówku pozwala wybrać motyw na stałe.
- Wszystkie stany widoku można obejrzeć na jednej stronie deweloperskiej.
- `npm test` odrzuca kolory wpisane na sztywno i zbyt słaby kontrast palety.

### Key Discoveries:

- `light-dark()` przechodzi bez zmian przez Sass i esbuild z repo (sprawdzone 2027-01-01), a dwie ostatnie wersje przeglądarek z PRD ją obsługują. Każdy token zapisujemy raz.
- Testy aplikacji budują się w konfiguracji `development`, więc trasa deweloperska będzie widoczna w `src/app/app.routes.spec.ts`: musi stać przed `**` i mieć tytuł kończący się na „Z kim mi po drodze”.
- `src/app/app.spec.ts` sprawdza dokładną listę linków w `.account` i jej brak przed odpowiedzią API. Przełącznik musi być poza tą nawigacją.
- `LEGAL_REVIEWED = false` blokuje wdrożenie całej aplikacji (`scripts/check-go-live.mjs`), stąd podział na dwa PR-y.

## What We're NOT Doing

- Nie zmieniamy układu listy quizów, ekranów kont, „Moje wyniki” ani panelu admina; dostają tylko nowe wartości tokenów i klas globalnych. Wyjątek: zapisany wynik używa wspólnej listy partii.
- Nie ruszamy API, bazy, wzoru wyniku ani kolejności partii.
- Nie podnosimy `TERMS_VERSION`; zostaje „2”.
- Trasa nie pokazuje liczby odpowiedzi ani pominiętych pytań, tylko pozycję w quizie.
- Nie animujemy tras partii w wyniku i nie wyróżniamy pierwszej partii.
- Nie dodajemy zależności: bez Playwrighta, Storybooka, biblioteki komponentów i plików fontów.
- Nie synchronizujemy motywu między otwartymi kartami ani z kontem użytkownika.

## Implementation Approach

Najpierw narzędzia do oglądania i pilnowania, potem wartości, potem widok, na końcu stany. Tokeny zachowują obecne nazwy, więc pozostałe ekrany przejmują paletę bez edycji. Nowe elementy to dwa małe komponenty w `src/app/ui/`. Przełącznik zmienia tylko atrybut na `<html>`, a ten tylko `color-scheme`; reszta wynika z `light-dark()`.

## Critical Implementation Details

- **Kolejność w PR 2:** nowy tekst polityki i `LEGAL_REVIEWED = false` wchodzą do gałęzi razem. PR scalamy dopiero po przeglądzie właściciela i powrocie na `true`, inaczej `main` nie da się wdrożyć.
- **Start strony:** zapisany motyw trzeba ustawić przed pierwszym rysowaniem, czyli w krótkim skrypcie w `<head>` w `index.html`, nie w Angularze.
- **Fokus po wyniku:** przycisk „Pokaż wynik” znika razem z ekranem pytania, więc fokus przenosimy po wyrenderowaniu wyniku (wzorzec `afterNextRender` z `src/app/admin/quiz-editor/quiz-editor.ts`).

## Faza 1: Podgląd stanów i strażnik

### Overview

Powstaje strona deweloperska z prawdziwym widokiem quizu w różnych stanach oraz skrypt pilnujący kolorów. Wygląd aplikacji się nie zmienia.

### Changes Required:

#### 1. Trasa tylko dla dewelopera

**File**: `src/environments/environment.ts`, `src/environments/environment.development.ts`, `src/app/app.routes.ts`

**Intent**: Udostępnić podgląd przy `npm start`, a z builda produkcyjnego wyłączyć go całkowicie.

**Contract**: `environment.devRoutes: Routes`; w produkcji pusta tablica, w developmencie leniwie ładowana trasa `dev/podglad` z tytułem „Podgląd stanów | Z kim mi po drodze”. `app.routes.ts` wstawia ją przed `**`.

#### 2. Strona podglądu

**File**: `src/app/dev-preview/` (komponent, szablon, style)

**Intent**: Pokazać prawdziwy `QuizRun` we wszystkich stanach naraz, bez API i bazy.

**Contract**: Każdy kafelek podaje własne atrapy `QuizApi`, `ResultsApi` i `AuthState` przez `providers` komponentu. Stany głębsze niż pierwszy ekran osiąga, klikając istniejące `data-answer` i `data-action`. Kafelki: pytanie pierwsze, pytanie z zaznaczoną odpowiedzią, ostatnie z blokadą wyniku, wysyłanie, błąd wysłania, ładowanie, błąd wczytania, quiz nieistniejący, quiz bez pytań, wynik anonimowy (z partią bez danych i remisem), wynik po zalogowaniu (zgoda, zapisywanie, zapisano, błąd zapisu). Do tego zestaw samych przycisków i pól. Dane są zmyślone i tak opisane; żadnych zapisów w przeglądarce.

#### 3. Strażnik kolorów

**File**: `scripts/check-ui-tokens.mjs`, `package.json`

**Intent**: Zatrzymać w CI kolory wpisane na sztywno.

**Contract**: Skrypt bez zależności; kod wyjścia 1 i lista `plik:linia` przy trafieniu. Skanuje `.scss` i `.html` w `src/app` oraz `src/styles.scss` poza blokiem definicji tokenów; wykrywa hex, `rgb/hsl/oklch` i nazwane kolory w wartościach. Nowy skrypt npm `test:ui`, uruchamiany jako pierwszy w `npm test`.

### Success Criteria:

#### Automated Verification:

- Wszystkie testy przechodzą: `npm test`
- Strażnik przechodzi na obecnym kodzie, a z dopisanym na próbę `color: #123456` kończy się błędem z plikiem i linią
- Build produkcyjny przechodzi i nie zawiera podglądu: `npm run build`, potem wyszukanie `dev/podglad` w `dist/` nic nie znajduje

#### Manual Verification:

- `http://localhost:4200/dev/podglad` pokazuje wszystkie wymienione kafelki bez uruchomionego API
- Zrzuty stanu wyjściowego (komputer i telefon, jasny i ciemny) są zachowane do porównania w opisie PR

**Implementation Note**: Po automatycznej weryfikacji zatrzymaj się i poczekaj na potwierdzenie ręczne przed kolejną fazą.

---

## Faza 2: Tokeny

### Overview

Nowa paleta i brakujące tokeny w `src/styles.scss`. Po tej fazie cała aplikacja ma nowe kolory, ale stary układ. Zamyka zarzuty 2 i 3, otwiera drogę do 4.

### Changes Required:

#### 1. Paleta i schemat kolorów

**File**: `src/styles.scss`

**Intent**: Zastąpić dwa bloki wartości jednym i umożliwić wymuszenie motywu.

**Contract**: Wartości dokładnie z tabeli „Paleta” w `change.md`, zapisane jako `light-dark(jasny, ciemny)` pod obecnymi nazwami oraz nowymi `--border-strong`, `--accent-hover`, `--ring`, `--disabled-bg` (`#e3eaeb` / `#223134`) i `--disabled-text` (`#566669` / `#93a6a9`). Blok `@media (prefers-color-scheme)` znika. Kontrakt, na którym opiera się faza 5:

```scss
:root {
  color-scheme: light dark;
}
:root[data-theme='light'] {
  color-scheme: light;
}
:root[data-theme='dark'] {
  color-scheme: dark;
}
```

#### 2. Skale

**File**: `src/styles.scss`

**Intent**: Dać widokom krótką listę wymiarów zamiast 17 różnych wartości.

**Contract**: Odstępy `--space-1…6` = 0.25, 0.5, 0.75, 1, 1.5, 2rem; promienie `--radius-sm` 0.5rem, `--radius-md` 0.75rem, `--radius-control` 1.375rem (połowa wysokości przycisku, więc wieloliniowy napis nadal wygląda dobrze), `--radius-pill` 999px; pismo `--text-xs` 0.75, `--text-sm` 0.9, `--text-md` 1, `--text-lg` 1.2, `--text-xl` 1.6rem; `--content-width` 40rem. Klasy globalne używają skali.

#### 3. Stany kontrolek

**File**: `src/styles.scss`, `src/app/quiz-run/quiz-run.scss`, `src/app/admin/quiz-editor/quiz-editor.scss`

**Intent**: Sprawić, by przyciski i pola były widoczne i czytelne w każdym stanie.

**Contract**: `.button` i pola mają obramowanie `--border-strong`, przycisk promień `--radius-control`. `.primary` i `.selected` zmieniają tło na `--accent-hover` po najechaniu. Każdy obrys fokusu używa `--ring` z odstępem, także zwykłe linki i `button.link`. Zablokowane używają tokenów zamiast `opacity`; zablokowany `.selected` nadal wygląda na wybrany. Pola wyboru dostają `accent-color`.

#### 4. Kontrola kontrastu

**File**: `scripts/check-ui-tokens.mjs`

**Intent**: Pilnować czytelności palety przy przyszłych zmianach.

**Contract**: Skrypt odczytuje pary `light-dark()` i dla obu motywów wymaga co najmniej 4,5:1 dla tekstu (`text`, `muted`, `accent` na `bg`, `surface`, `note-bg`; `accent-text` na `accent` i `accent-hover`; `error-text` na `error-bg` i `surface`; `accent` na `error-bg`; `disabled-text` na `disabled-bg`) oraz 3:1 dla `border-strong` i `ring` na `bg` i `surface` oraz `accent` na `track`.

### Success Criteria:

#### Automated Verification:

- Strażnik przechodzi razem z kontrolą kontrastu obu motywów: `npm run test:ui`
- Wszystkie testy przechodzą: `npm test`
- Build produkcyjny przechodzi, a wynikowy CSS zawiera `light-dark(`: `npm run build`

#### Manual Verification:

- Podgląd stanów jest czytelny w obu motywach; pola wyboru i paski przewijania są ciemne w ciemnym
- Lista quizów, logowanie, rejestracja, „Moje wyniki” i panel admina wyglądają poprawnie w obu motywach, na komputerze i telefonie
- Fokus widać na każdym przycisku, polu i linku przy przechodzeniu klawiszem Tab

**Implementation Note**: Po automatycznej weryfikacji zatrzymaj się i poczekaj na potwierdzenie ręczne przed kolejną fazą.

---

## Faza 3: Komponenty i widok

### Overview

Motyw trasy trafia do quizu i wyniku. Zamyka zarzuty 1 i 4.

### Changes Required:

#### 1. Linia trasy

**File**: `src/app/ui/route-line/`

**Intent**: Jeden rysunek trasy dla postępu i dla zgodności z partią.

**Contract**: Wejścia: `value` (0–100), `label` (opcjonalny) i `animated` (domyślnie wyłączone). Z etykietą ma `role="img"` i `aria-label`; bez niej jest ukryta dla czytników. Punkt nie wychodzi poza linię przy 0 i 100. Przesunięcie trwa ok. 0,2 s tylko przy `animated` i znika przy `prefers-reduced-motion: reduce`.

#### 2. Lista partii

**File**: `src/app/ui/party-results/`, `src/app/my-results/saved-result.*`, `src/app/quiz-run/quiz-run.*`

**Intent**: Zastąpić dwie kopie jedną i zmieścić partie w jednej karcie.

**Contract**: Wejścia: `parties: PartyResult[]`, `answered: number`, `saved: boolean` (czas przeszły w zdaniu o braku stanowiska). Jedna `.card`, wewnątrz `<ol>` z partiami oddzielonymi linią; kolejność dokładnie z wejścia; każda trasa w tym samym kolorze, bez animacji. Zachowane: `data-testid="party"`, etykieta „{partia}: {n}% zgodności”, „brak danych” bez trasy, „na podstawie k z M pytań”. Stare style `.results`, `.row`, `.value`, `.bar` znikają z obu widoków.

#### 3. Ekran pytania

**File**: `src/app/quiz-run/quiz-run.html`, `src/app/quiz-run/quiz-run.scss`

**Intent**: Pokazać postęp jako trasę i uporządkować wymiary.

**Contract**: Pod „Pytanie n z N” linia trasy z `value = n / N * 100`, animowana; pominięte pytania nie mają na nią wpływu. Trzy odpowiedzi wyglądają jednakowo. Plik stylów używa tylko tokenów; wyjątkiem są grubości linii i próg szerokości.

#### 4. Wynik na szerokim ekranie

**File**: `src/app/quiz-run/quiz-run.html`, `src/app/quiz-run/quiz-run.scss`, `src/app/app.scss`, `src/styles.scss`

**Intent**: Na komputerze pokazać partie i uzasadnienia obok siebie, a pytania zostawić w wąskiej kolumnie.

**Contract**: `.content` bierze szerokość z `--content-width`; gdy na stronie jest układ wyniku, `body:has(.result-layout)` podnosi ją do 64rem. Zapytanie o kontener na hoście `QuizRun`: od 56rem dwie kolumny (partie 22rem, uzasadnienia reszta), poniżej jedna. Wstęp nad kolumnami; zapis i przyciski pod nimi. Kolejność w DOM bez zmian. Zapisany wynik zostaje w jednej kolumnie.

#### 5. Neutralne teksty

**File**: `src/app/quiz-run/quiz-run.html`, `src/app/my-results/saved-result.html`, `src/app/ui/party-results/`

**Intent**: Usunąć formę męską.

**Contract**: „Twoje odpowiedzi: {answered} z {total} pytań.” oraz „Partia nie ma (nie miała) stanowiska w żadnym z pytań, na które padła Twoja odpowiedź.”

### Success Criteria:

#### Automated Verification:

- Testy komponentów pokrywają: granice trasy 0 i 100, trasę bez etykiety, kolejność i remis partii, brak danych, oba czasy zdania: `npm run test:app`
- Test quizu potwierdza, że przy pytaniu 7 z 8 po pominięciu wcześniejszych trasa stoi na 87,5%: `npm run test:app`
- Wszystkie testy przechodzą: `npm test`
- Wyszukanie `dpowiedziałeś` w `src/app` nic nie znajduje, a `.bar` nie występuje w `quiz-run.scss` ani `saved-result.scss`

#### Manual Verification:

- Pytanie i wynik zgadzają się z kierunkiem „Szlak” w obu motywach przy 390px i na komputerze
- Na komputerze wynik ma dwie kolumny, pytanie jedną, a przejście między nimi nie wygląda na błąd
- Wynik po quizie i ten sam zapisany wynik mają identyczną listę partii
- Żadna partia nie jest wyróżniona kolorem ani układem

**Implementation Note**: Po automatycznej weryfikacji zatrzymaj się i poczekaj na potwierdzenie ręczne przed kolejną fazą.

---

## Faza 4: Stany i zasada

### Overview

Dopracowanie przejść i stanów nietypowych, macierz siedmiu stanów i reguła dla kolejnych zmian. Zamyka zarzut 5 i kończy PR 1.

### Changes Required:

#### 1. Fokus i komunikaty

**File**: `src/app/quiz-run/quiz-run.ts`, `src/app/quiz-run/quiz-run.html`

**Intent**: Osoba z klawiaturą lub czytnikiem ma wiedzieć, że ekran się zmienił.

**Contract**: Po wyniku fokus na nagłówku „Twój wynik”; po „Rozwiąż jeszcze raz” na nagłówku pytania (oba z `tabindex="-1"`). Przy zmianie pytania fokus zostaje na przycisku, a region `aria-live` obejmuje numer i treść pytania. W trakcie wysyłania przycisk ma napis „Liczenie wyniku…”.

#### 2. Wczytywanie i błędy

**File**: `src/app/quiz-run/quiz-run.ts`, `src/app/quiz-run/quiz-run.html`

**Intent**: Oddzielić brak quizu od awarii i pokazać, że coś się dzieje.

**Contract**: Odpowiedź 404 oraz niepoprawny identyfikator w adresie dają „Nie ma takiego quizu.” z linkiem do listy, bez ponawiania. Inne błędy: obecny tekst, „Spróbuj ponownie” i „Wróć do listy” wyraźnie rozdzielone. Ładowanie ma `role="status"` i zajmuje miejsce tak, by treść nie skakała.

#### 3. Zasada dla agentów

**File**: `CLAUDE.md`

**Intent**: Następna zmiana ma korzystać z tych samych tokenów i komponentów.

**Contract**: Krótka sekcja UI przed blokiem `<!-- BEGIN @przeprogramowani/10x-cli -->`: tokeny w `src/styles.scss`, komponenty w `src/app/ui/` (sprawdź przed utworzeniem nowego), zakaz literałów kolorów i nowych wymiarów spoza skali, neutralność wobec partii, podgląd pod `/dev/podglad`, `npm run test:ui`. Uzupełnić też listę poleceń i opis stanu projektu.

### Success Criteria:

#### Automated Verification:

- Testy quizu pokrywają: fokus po wyniku i po ponownym starcie, 404 bez przycisku ponowienia, niepoprawny identyfikator, błąd serwera z ponowieniem, napis w trakcie wysyłania: `npm run test:app`
- Wszystkie testy przechodzą: `npm test`
- Build produkcyjny przechodzi: `npm run build`

#### Manual Verification:

- Macierz default, hover, focus-visible, disabled, error, empty, loading jest przejrzana na podglądzie w obu motywach, na komputerze i przy 390px; zrzuty są w opisie PR 1
- Cały quiz da się przejść samą klawiaturą, od startu do szczegółów wyniku
- Panel zapisu wyniku jest obejrzany w działającej aplikacji po zalogowaniu
- `/quiz/999` pokazuje „Nie ma takiego quizu.” z działającym linkiem

**Implementation Note**: Po potwierdzeniu ręcznym otwórz PR 1 z fazami 1–4. Fazę 5 zacznij na nowej gałęzi z `main` po jego scaleniu.

---

## Faza 5: Przełącznik i polityka

### Overview

Przycisk motywu w nagłówku z zapamiętaniem wyboru i zgodny z nim tekst polityki. Osobny PR 2.

### Changes Required:

#### 1. Stan motywu

**File**: `src/app/theme.ts`

**Intent**: Jedno miejsce, które zna wybór, stosuje go i zapisuje.

**Contract**: Serwis z sygnałem `'system' | 'light' | 'dark'`. Klucz `motyw` w `localStorage` ma tylko `light` lub `dark`; „system” usuwa wpis i atrybut `data-theme`. Zapis wyłącznie po kliknięciu, nigdy przy starcie. Nieznana wartość oznacza „system”. Gdy pamięć jest niedostępna, wybór działa do odświeżenia strony i nic nie zgłasza błędu.

#### 2. Motyw przed pierwszym rysowaniem

**File**: `src/index.html`

**Intent**: Uniknąć mignięcia złego motywu.

**Contract**: Krótki skrypt w `<head>` przed stylami odczytuje ten sam klucz i ustawia `data-theme` tylko dla `light` lub `dark`; błąd odczytu ignoruje. Niczego nie zapisuje.

#### 3. Przycisk

**File**: `src/app/app.html`, `src/app/app.ts`, `src/app/app.scss`

**Intent**: Zmieniać motyw jednym przyciskiem.

**Contract**: Przycisk w nagłówku poza `nav.account`, widoczny od razu i dla każdego. Kolejność: system → jasny → ciemny → system. Ikona SVG w kodzie, w kolorze tekstu, pokazuje bieżący wybór. Nazwa dostępna i dymek: „Motyw: systemowy. Zmień na jasny” (odpowiednio dla pozostałych); zmiana jest ogłaszana uprzejmie. Pole dotyku co najmniej 2.75rem; nagłówek mieści się przy 390px.

#### 4. Polityka prywatności

**File**: `src/app/legal/privacy-policy/privacy-policy.html`, `src/app/legal/legal.config.ts`

**Intent**: Polityka ma mówić prawdę o pamięci przeglądarki.

**Contract**: Ostatnie zdanie punktu 6 zastępuje: „Nie używamy plików cookie analitycznych ani reklamowych. Jeśli wybierzesz jasny lub ciemny motyw, zapamiętujemy ten wybór w pamięci lokalnej Twojej przeglądarki, aby strona wyglądała tak samo przy następnej wizycie. Nie wysyłamy go na serwer. Usuniesz go, wracając do motywu systemowego albo czyszcząc dane przeglądarki. Niczego więcej w pamięci lokalnej nie zapisujemy.” `LEGAL_REVIEWED = false` do przeglądu; po nim `true` i nowa `EFFECTIVE_DATE`. `TERMS_VERSION` bez zmian w aplikacji i API.

#### 5. Dokumentacja

**File**: `CLAUDE.md`, `src/app/auth/auth-state.ts`

**Intent**: Opisy nie mogą przeczyć kodowi.

**Contract**: Sekcja UI i opis stanu projektu wspominają przełącznik, klucz `motyw` oraz datę przeglądu tekstu. Komentarz w `auth-state.ts` pozostaje prawdziwy i się nie zmienia, chyba że brzmi jak zakaz dla całej aplikacji.

### Success Criteria:

#### Automated Verification:

- Testy motywu pokrywają: cykl trzech ustawień, zapis tylko po kliknięciu, usunięcie wpisu przy „system”, nieznaną wartość, niedostępną pamięć: `npm run test:app`
- Test potwierdza, że skrypt w `index.html` używa tego samego klucza co serwis i nie wywołuje `setItem`: `npm test`
- Istniejące testy braku zapisów w quizie i na kontach przechodzą bez zmian: `npm run test:app`
- Przed scaleniem przechodzi kontrola wdrożenia: `node scripts/check-go-live.mjs`

#### Manual Verification:

- Wybrany motyw przetrwa odświeżenie i nie miga przy starcie, także gdy system ma przeciwny
- Powrót do „system” usuwa wpis z pamięci przeglądarki, a strona znów idzie za systemem
- Nagłówek jest czytelny przy 390px dla osoby niezalogowanej, zalogowanej i admina
- Właściciel przeczytał i zatwierdził nowy punkt 6 polityki

**Implementation Note**: Scal PR 2 dopiero, gdy `LEGAL_REVIEWED` wróci na `true`.

---

## Testing Strategy

### Unit Tests:

- Linia trasy: 0, 100, z etykietą i bez niej.
- Lista partii: kolejność z wejścia, remis, brak danych, oba czasy.
- Quiz: pozycja na trasie mimo pominięć, fokus, 404 a awaria.
- Motyw: cykl, zapis tylko po kliknięciu, uszkodzona i niedostępna pamięć.

### Integration Tests:

- Strona podglądu jest sprawdzianem wizualnym całego widoku z atrapami API. Nie dodajemy nowych testów z bazą, bo API się nie zmienia.

### Manual Testing Steps:

1. Przejdź quiz na telefonie (390px) w ciemnym motywie, pomijając część pytań; sprawdź trasę i wynik.
2. Powtórz na komputerze w jasnym, używając tylko klawiatury.
3. Zaloguj się, zapisz wynik i porównaj listę partii z zapisanym wynikiem.
4. Otwórz `/quiz/999` i `/quiz/abc`.
5. Przejrzyj panel admina i formularze kont w obu motywach.
6. (PR 2) Ustaw motyw przeciwny do systemowego i odśwież stronę kilka razy.

## Performance Considerations

Bez nowych zależności i fontów. Strona podglądu nie trafia do produkcji. Animacja dotyczy jednego punktu i trwa ok. 0,2 s.

## Migration Notes

Brak zmian w bazie i API. Wycofanie to cofnięcie PR-a. Po cofnięciu PR 2 wpis `motyw` może zostać w przeglądarkach, ale nikt go nie odczyta. PR 1 i PR 2 wymagają ręcznego wdrożenia, jak dotychczas.

## References

- Zakres, paleta i neutralność: `context/changes/quiz-szlak-theme/change.md`
- Audyt i zarzuty: `context/changes/quiz-szlak-theme/research.md`
- Wzorzec fokusu: `src/app/admin/quiz-editor/quiz-editor.ts`
- Wzorzec skryptu kontrolnego: `scripts/check-go-live.mjs`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Podgląd stanów i strażnik

#### Automated

- [x] 1.1 Wszystkie testy przechodzą: `npm test` — f94cd57
- [x] 1.2 Strażnik przechodzi na obecnym kodzie, a z dopisanym na próbę `color: #123456` kończy się błędem z plikiem i linią — f94cd57
- [x] 1.3 Build produkcyjny przechodzi i nie zawiera podglądu: `npm run build`, potem wyszukanie `dev/podglad` w `dist/` nic nie znajduje — f94cd57

#### Manual

- [x] 1.4 `http://localhost:4200/dev/podglad` pokazuje wszystkie wymienione kafelki bez uruchomionego API — f94cd57
- [x] 1.5 Zrzuty stanu wyjściowego (komputer i telefon, jasny i ciemny) są zachowane do porównania w opisie PR — f94cd57

### Phase 2: Tokeny

#### Automated

- [x] 2.1 Strażnik przechodzi razem z kontrolą kontrastu obu motywów: `npm run test:ui` — d650410
- [x] 2.2 Wszystkie testy przechodzą: `npm test` — d650410
- [x] 2.3 Build produkcyjny przechodzi, a wynikowy CSS zawiera `light-dark(`: `npm run build` — d650410

#### Manual

- [x] 2.4 Podgląd stanów jest czytelny w obu motywach; pola wyboru i paski przewijania są ciemne w ciemnym — d650410
- [x] 2.5 Lista quizów, logowanie, rejestracja, „Moje wyniki” i panel admina wyglądają poprawnie w obu motywach, na komputerze i telefonie — d650410
- [x] 2.6 Fokus widać na każdym przycisku, polu i linku przy przechodzeniu klawiszem Tab — d650410

### Phase 3: Komponenty i widok

#### Automated

- [x] 3.1 Testy komponentów pokrywają: granice trasy 0 i 100, trasę bez etykiety, kolejność i remis partii, brak danych, oba czasy zdania: `npm run test:app` — 155cd19
- [x] 3.2 Test quizu potwierdza, że przy pytaniu 7 z 8 po pominięciu wcześniejszych trasa stoi na 87,5%: `npm run test:app` — 155cd19
- [x] 3.3 Wszystkie testy przechodzą: `npm test` — 155cd19
- [x] 3.4 Wyszukanie `dpowiedziałeś` w `src/app` nic nie znajduje, a `.bar` nie występuje w `quiz-run.scss` ani `saved-result.scss` — 155cd19

#### Manual

- [x] 3.5 Pytanie i wynik zgadzają się z kierunkiem „Szlak” w obu motywach przy 390px i na komputerze — 155cd19
- [x] 3.6 Na komputerze wynik ma dwie kolumny, pytanie jedną, a przejście między nimi nie wygląda na błąd — 155cd19
- [x] 3.7 Wynik po quizie i ten sam zapisany wynik mają identyczną listę partii — 155cd19
- [x] 3.8 Żadna partia nie jest wyróżniona kolorem ani układem — 155cd19

### Phase 4: Stany i zasada

#### Automated

- [x] 4.1 Testy quizu pokrywają: fokus po wyniku i po ponownym starcie, 404 bez przycisku ponowienia, niepoprawny identyfikator, błąd serwera z ponowieniem, napis w trakcie wysyłania: `npm run test:app` — aaca5df
- [x] 4.2 Wszystkie testy przechodzą: `npm test` — aaca5df
- [x] 4.3 Build produkcyjny przechodzi: `npm run build` — aaca5df

#### Manual

- [x] 4.4 Macierz default, hover, focus-visible, disabled, error, empty, loading jest przejrzana na podglądzie w obu motywach, na komputerze i przy 390px; zrzuty są w opisie PR 1 — aaca5df
- [x] 4.5 Cały quiz da się przejść samą klawiaturą, od startu do szczegółów wyniku — aaca5df
- [x] 4.6 Panel zapisu wyniku jest obejrzany w działającej aplikacji po zalogowaniu — aaca5df
- [x] 4.7 `/quiz/999` pokazuje „Nie ma takiego quizu.” z działającym linkiem — aaca5df

### Phase 5: Przełącznik i polityka

#### Automated

- [x] 5.1 Testy motywu pokrywają: cykl trzech ustawień, zapis tylko po kliknięciu, usunięcie wpisu przy „system”, nieznaną wartość, niedostępną pamięć: `npm run test:app` — 810cd15
- [x] 5.2 Test potwierdza, że skrypt w `index.html` używa tego samego klucza co serwis i nie wywołuje `setItem`: `npm test` — 810cd15
- [x] 5.3 Istniejące testy braku zapisów w quizie i na kontach przechodzą bez zmian: `npm run test:app` — 810cd15
- [x] 5.4 Przed scaleniem przechodzi kontrola wdrożenia: `node scripts/check-go-live.mjs` — 810cd15

#### Manual

- [x] 5.5 Wybrany motyw przetrwa odświeżenie i nie miga przy starcie, także gdy system ma przeciwny — 810cd15
- [x] 5.6 Powrót do „system” usuwa wpis z pamięci przeglądarki, a strona znów idzie za systemem — 810cd15
- [x] 5.7 Nagłówek jest czytelny przy 390px dla osoby niezalogowanej, zalogowanej i admina — 810cd15
- [x] 5.8 Właściciel przeczytał i zatwierdził nowy punkt 6 polityki — 810cd15
