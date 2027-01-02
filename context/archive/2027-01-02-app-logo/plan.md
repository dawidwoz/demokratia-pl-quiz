# Logo w nagłówku, na karcie i na obrazie wyniku: plan implementacji

## Overview

Serwis dostaje własny znak „łagodna fala”: punkt startu, trasa z podwójnym łukiem i pierścień na końcu. Znak staje obok nazwy w nagłówku, zastępuje ikonę Angulara na karcie i trafia na pobierany obraz wyniku. Strażnik pilnuje, żeby wszystkie wersje miały ten sam kształt i kolor.

## Current State Analysis

- Marka w nagłówku to link z samym tekstem (`src/app/app.html:2`, styl `src/app/app.scss:10-17`), bez stylu hover.
- Ikona karty to domyślny `public/favicon.ico` ze startera; `src/index.html:17` ma jeden link do ikony.
- Obraz wyniku pisze markę jako tekst w kolorze `--accent` (`src/app/ui/result-image/result-image-layout.ts:108`).
- Strażnik `scripts/check-ui-tokens.mjs` czyta pliki `.scss` i `.html` z `src/app`. Nie widzi `public/` ani szablonów w plikach `.ts`.
- Potrzebne kolory są już tokenami, więc paleta się nie zmienia.

## Desired End State

- W nagłówku każdej strony stoi znak i nazwa, w obu motywach; najechanie zmienia kolor obu.
- Karta przeglądarki i skrót na telefonie pokazują ten sam znak, biały na petrolu.
- Pobrany obraz wyniku ma znak przed nazwą serwisu.
- `npm run test:ui` nie przechodzi, gdy kształt lub kolor w `public/icon.svg` odbiega od komponentu i tokenów.

### Key Discoveries:

- Wzór SVG w szablonie: ikona motywu, `src/app/app.html:32`, kolor przez `currentColor` w SCSS.
- `src/app/app.spec.ts:36` sprawdza nazwę w `.brand`; nazwa zostaje tekstem, więc test przechodzi bez zmian.
- Rozmiary znaku są w skali: `--space-6` to 32 px, `--space-5` to 24 px. Próg telefonu już istnieje: `30rem` (`src/app/app.scss:70`).
- Wiersz marki na obrazie ma 43,2 px (32 × 1,35), więc znak 40 px nie zmieni wysokości obrazu.
- jsdom nie ma canvasu ani `Path2D`; test zapisu obrazu używa atrapy kontekstu (`result-image-saver.spec.ts`).

## What We're NOT Doing

- Nie zmieniamy palety, tekstów, kolejności partii ani układu nagłówka poza znakiem.
- Nie dodajemy manifestu, `theme-color`, osobnej ikony dla ciemnego motywu ani nowej zależności.
- Nie wersjonujemy adresów ikon: część osób zobaczy przez jakiś czas starą ikonę (decyzja właściciela).
- Nie dodajemy skryptu do generowania PNG i ICO; robimy je raz, a kroki zapisujemy w `change.md`.
- Nie ruszamy wymiarów poza skalą w nawigacji, treści i stopce (zarzut 6 z `research.md`, odłożony).
- Nie rozszerzamy strażnika na szablony w plikach `.ts`. Logo ma szablon w `.html`, więc go to nie dotyczy.

## Implementation Approach

Kształt ma jedno źródło w aplikacji: stałą `LOGO_MARK`. Czyta ją komponent nagłówka i rysowanie obrazu. Druga kopia jest tylko w `public/icon.svg`, bo plik statyczny nie może importować kodu; zgodność obu sprawdza strażnik. Kolor nadaje miejsce użycia, nie znak.

Znak, `viewBox="0 0 32 32"`:

| Część     | Geometria                    | Rysowanie                                   |
| --------- | ---------------------------- | ------------------------------------------- |
| Trasa     | `M7 26C19 26 11 8 19.5 8`    | linia 4, zaokrąglone końce, bez wypełnienia |
| Pierścień | środek (24, 8), promień 4,25 | linia 3,5, bez wypełnienia                  |
| Start     | środek (7, 26), promień 3,5  | wypełnienie                                 |

## Critical Implementation Details

- **Stała musi się wczytać w samym Node.** Strażnik importuje `logo-mark.ts` bezpośrednio (Node usuwa typy; lokalnie 25, w testach 24). Plik nie może mieć importów ani składni, której nie da się usunąć, np. `enum`.
- **Kolor pierścienia i trasy na canvasie.** Znak używa tylko `--accent`, który jest już na liście `IMAGE_COLOURS`; nowy token na tej liście zepsułby test kolorów.

## Phase 1: Logo w nagłówku

### Overview

Wspólny komponent ze znakiem i marka w nagłówku z hover i fokusem. Zamyka zarzuty 2 i 3. Przed startem: nowa gałąź `feat/app-logo` z aktualnego `origin/main`.

### Changes Required:

#### 1. Kształt znaku

**File**: `src/app/ui/logo/logo-mark.ts`

**Intent**: Jedno źródło kształtu dla nagłówka i obrazu wyniku.

**Contract**: Eksport `LOGO_MARK` (`as const`) z polami `size` (32), `route` (`d`, `width`), `ring` (`x`, `y`, `radius`, `width`) i `start` (`x`, `y`, `radius`), z wartościami z tabeli powyżej.

#### 2. Komponent logo

**File**: `src/app/ui/logo/logo.ts`, `logo.html`, `logo.scss`, `logo.spec.ts`

**Intent**: Narysować znak w kolorze i rozmiarze, które nada rodzic.

**Contract**: `<app-logo />`, klasa `Logo`, bez wejść. Element jest ozdobny (`aria-hidden="true"`), bo nazwa stoi obok. Atrybuty SVG pochodzą z `LOGO_MARK`, kolor z `currentColor` w SCSS, a SVG wypełnia szerokość hosta. Test: atrybuty zgodne ze stałą i `aria-hidden`.

#### 3. Nagłówek

**File**: `src/app/app.html`, `src/app/app.scss`, `src/app/app.ts`, `src/app/app.spec.ts`

**Intent**: Postawić znak przed nazwą i pokazać, że marka jest linkiem.

**Contract**: `.brand` zawiera `<app-logo />` i nazwę jako tekst, w jednej linii z odstępem `--space-2`. Znak: `--accent`, szerokość `--space-6`, a do `30rem` `--space-5`. Hover: znak i nazwa w `--accent-hover`, bez podkreślenia. Fokus: istniejąca globalna ramka. Test: znak jest w marce, a dostępna nazwa linku to nadal „Z kim mi po drodze”.

### Success Criteria:

#### Automated Verification:

- Testy aplikacji przechodzą, także nowe testy logo i marki: `npm run test:app`
- Strażnik nie znajduje literałów kolorów: `npm run test:ui`

#### Manual Verification:

- Nagłówek przy 390 px ma nadal 97 px wysokości, a na komputerze 61 px (bez logowania)
- Znak i nazwa są czytelne w obu motywach, a hover i fokus z klawiatury widać na obu
- Nagłówek zalogowanej osoby i admina nie rozjeżdża się przy 390 px

**Implementation Note**: Po automatycznych testach zatrzymaj się i poczekaj na potwierdzenie ręcznych punktów.

---

## Phase 2: Ikona karty i telefonu

### Overview

Trzy pliki ikon i linki do nich. Zamyka zarzut 1.

### Changes Required:

#### 1. Ikona wektorowa

**File**: `public/icon.svg`

**Intent**: Ostra ikona w przeglądarkach, które czytają SVG, i wzór dla pozostałych plików.

**Contract**: `viewBox="0 0 32 32"`, kafel 32×32 z `rx="7"` w `#0f6470`, znak w `#ffffff` bez skalowania. Geometria znaku taka jak w `LOGO_MARK`. Bez reguł motywu.

#### 2. Ikony rastrowe

**File**: `public/favicon.ico`, `public/apple-touch-icon.png`, `context/changes/app-logo/change.md`

**Intent**: Ikona dla starszych przeglądarek i dla ekranu głównego telefonu. Pliki powstają raz, lokalną przeglądarką, i trafiają do repozytorium.

**Contract**: ICO zawiera 32×32 i 16×16, oba z `icon.svg`. PNG ma 180×180, pełne tło `#0f6470` bez zaokrągleń i przezroczystości, a znak na polu 140×140 pośrodku. Kroki generowania są opisane w `change.md`, w sekcji „Pliki ikon”.

#### 3. Linki

**File**: `src/index.html`

**Intent**: Wskazać przeglądarce właściwy plik.

**Contract**: `sizes="32x32"` przy ICO jest potrzebne: bez niego Chrome wybiera ICO zamiast SVG.

```html
<link rel="icon" href="favicon.ico" sizes="32x32" />
<link rel="icon" href="icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="apple-touch-icon.png" />
```

### Success Criteria:

#### Automated Verification:

- Build przechodzi, a `dist/z-kim-mi-po-drodze/browser/` zawiera trzy pliki ikon: `npm run build`
- Nagłówki plików potwierdzają rozmiary: ICO 32 i 16, PNG 180×180

#### Manual Verification:

- Karta w Chrome lub Edge oraz w Firefoksie pokazuje nowy znak, na jasnym i ciemnym pasku kart
- `apple-touch-icon.png` ma równy margines i pełne tło

**Implementation Note**: Po automatycznych testach zatrzymaj się i poczekaj na potwierdzenie ręcznych punktów.

---

## Phase 3: Logo na obrazie wyniku

### Overview

Znak przed nazwą serwisu na pobieranym PNG, w motywie, w którym użytkownik ogląda stronę. Zamyka zarzut 5.

### Changes Required:

#### 1. Układ obrazu

**File**: `src/app/ui/result-image/result-image-layout.ts`, `result-image-layout.spec.ts`

**Intent**: Dać znakowi miejsce w wierszu marki, nie zmieniając reszty obrazu.

**Contract**: Nowy rodzaj elementu `MarkItem` (`kind: 'mark'`, `x`, `y`, `size`, `colour`) w typie `ImageItem`. Znak: 40 px, od lewego marginesu, wyśrodkowany w wierszu marki; nazwa zaczyna się 12 px za nim. Test: dokładnie jeden znak, nazwa za nim bez nakładania, znak mieści się w wierszu marki.

#### 2. Rysowanie

**File**: `src/app/ui/result-image/result-image-saver.ts`, `result-image-saver.spec.ts`

**Intent**: Narysować znak z tej samej stałej co nagłówek.

**Contract**: Rysowanie z `LOGO_MARK` przez `Path2D`, przesunięcie i skalę, a potem przywrócenie stanu kontekstu, żeby następne elementy się nie przesunęły. Atrapa kontekstu w teście dostaje potrzebne metody, a `Path2D` jest podstawiany przez `vi.stubGlobal`. Test: trasa narysowana raz ze ścieżki `LOGO_MARK.route.d`, a stan zapisany i przywrócony.

### Success Criteria:

#### Automated Verification:

- Testy układu i rysowania przechodzą: `npm run test:app`

#### Manual Verification:

- Pobrany obraz ma ostry znak przed nazwą, w jasnym i ciemnym motywie
- Wysokość obrazu i reszta układu są takie jak przed zmianą

**Implementation Note**: Po automatycznych testach zatrzymaj się i poczekaj na potwierdzenie ręcznych punktów.

---

## Phase 4: Strażnik, podgląd i zasada

### Overview

Kopie znaku nie mogą się rozjechać, a następna osoba wie, gdzie jest logo. Zamyka zarzut 4.

### Changes Required:

#### 1. Strażnik

**File**: `scripts/check-ui-tokens.mjs`

**Intent**: Wykryć ikonę, która ma inny kształt albo stary kolor, oraz link do brakującego pliku.

**Contract**: Nowa grupa problemów obok obecnych, z tym samym formatem raportu i kodem wyjścia. Sprawdza, że: geometria w `public/icon.svg` jest równa `LOGO_MARK`; kolory w tym pliku to dokładnie jasne wartości `--accent` i `--accent-text`; każdy plik z linków do ikon w `src/index.html` istnieje w `public/`. Do `PAIRS` dochodzi `accent-hover` na `surface` z progiem tekstu (dziś 9,49:1 i 9,63:1).

#### 2. Podgląd stanów

**File**: `src/app/dev-preview/dev-preview.html`, `dev-preview.ts`

**Intent**: Pokazać znak w obu rozmiarach bez szukania go po stronach.

**Contract**: Sekcja „Kontrolki” dostaje wiersz ze znakiem 32 i 24 px. Stany hover i fokus ogląda się na nagłówku tej samej strony.

#### 3. Zasada dla agentów

**File**: `CLAUDE.md`

**Intent**: Następna zmiana użyje tego samego znaku.

**Contract**: W „UI rules”: logo to `<app-logo>` (`src/app/ui/logo/`), kształt w `logo-mark.ts`, kolor nadaje rodzic; po zmianie kształtu lub `--accent` trzeba odświeżyć `public/icon.svg`, ICO i PNG, a strażnik widzi tylko SVG. `logo` dochodzi do listy komponentów, a opis obrazu wyniku wspomina znak.

### Success Criteria:

#### Automated Verification:

- Strażnik przechodzi: `npm run test:ui`
- Strażnik odrzuca zmieniony kształt, zmieniony kolor i link do brakującego pliku (każdy przypadek sprawdzony na tymczasowej zmianie i cofnięty)
- Wszystkie testy i build przechodzą: `npm test`, `npm run build`

#### Manual Verification:

- Macierz stanów z „Testing Strategy” jest obejrzana na podglądzie w obu motywach, na komputerze i przy 390 px

**Implementation Note**: Po automatycznych testach zatrzymaj się i poczekaj na potwierdzenie ręcznych punktów.

---

## Testing Strategy

### Unit Tests:

- Logo: geometria ze stałej, element ukryty przed czytnikiem ekranu.
- Marka: znak obecny, nazwa linku bez zmian.
- Obraz: jeden znak, bez nakładania na nazwę, stan canvasu przywrócony.

Trzy części `npm test` (`test:ui`, `test:app`, `test:api`) nie zależą od siebie, więc lokalnie można je uruchomić równolegle.

### Macierz stanów logo

| Stan          | Co sprawdzić                                            |
| ------------- | ------------------------------------------------------- |
| default       | znak `--accent`, nazwa `--text`                         |
| hover         | znak i nazwa `--accent-hover`                           |
| focus-visible | globalna ramka wokół całej marki                        |
| disabled      | nie dotyczy: link zawsze działa                         |
| error         | nie dotyczy: znak jest w kodzie strony, nic nie pobiera |
| empty         | nie dotyczy: brak danych                                |
| loading       | nie dotyczy: widoczny przed odpowiedzią API             |

### Manual Testing Steps:

1. Otwórz stronę główną w obu motywach, na komputerze i przy 390 px.
2. Najedź na markę, potem przejdź do niej klawiszem Tab i wróć nią z quizu na listę.
3. Otwórz kilka kart i znajdź quiz po ikonie.
4. Ukończ quiz i pobierz obraz w jasnym i ciemnym motywie.

## Performance Considerations

Znak jest w paczce startowej i nie wymaga żądania. Limit paczki (ostrzeżenie od 500 kB) sprawdza build.

## Migration Notes

Bez zmian w bazie i API. Zmiana trafia na produkcję przy ręcznym wdrożeniu. Cofnięcie to cofnięcie PR-a; przeglądarki mogą wtedy przez jakiś czas pokazywać nową ikonę.

## References

- Zakres i znak: `context/changes/app-logo/change.md`
- Audyt i formaty ikon: `context/changes/app-logo/research.md`
- Motyw „Szlak”: `context/archive/2027-01-01-quiz-szlak-theme/change.md`
- Wzór ikony w szablonie: `src/app/app.html:32`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Logo w nagłówku

#### Automated

- [x] 1.1 Testy aplikacji przechodzą, także nowe testy logo i marki: `npm run test:app` — 6edbe9c
- [x] 1.2 Strażnik nie znajduje literałów kolorów: `npm run test:ui` — 6edbe9c

#### Manual

- [x] 1.3 Nagłówek przy 390 px ma nadal 97 px wysokości, a na komputerze 61 px (bez logowania) — 6edbe9c
- [x] 1.4 Znak i nazwa są czytelne w obu motywach, a hover i fokus z klawiatury widać na obu — 6edbe9c
- [x] 1.5 Nagłówek zalogowanej osoby i admina nie rozjeżdża się przy 390 px — 6edbe9c

### Phase 2: Ikona karty i telefonu

#### Automated

- [x] 2.1 Build przechodzi, a `dist/z-kim-mi-po-drodze/browser/` zawiera trzy pliki ikon: `npm run build` — 6edbe9c
- [x] 2.2 Nagłówki plików potwierdzają rozmiary: ICO 32 i 16, PNG 180×180 — 6edbe9c

#### Manual

- [x] 2.3 Karta w Chrome lub Edge oraz w Firefoksie pokazuje nowy znak, na jasnym i ciemnym pasku kart — 6edbe9c
- [x] 2.4 `apple-touch-icon.png` ma równy margines i pełne tło — 6edbe9c

### Phase 3: Logo na obrazie wyniku

#### Automated

- [x] 3.1 Testy układu i rysowania przechodzą: `npm run test:app` — 6edbe9c

#### Manual

- [x] 3.2 Pobrany obraz ma ostry znak przed nazwą, w jasnym i ciemnym motywie — 6edbe9c
- [x] 3.3 Wysokość obrazu i reszta układu są takie jak przed zmianą — 6edbe9c

### Phase 4: Strażnik, podgląd i zasada

#### Automated

- [x] 4.1 Strażnik przechodzi: `npm run test:ui` — 6edbe9c
- [x] 4.2 Strażnik odrzuca zmieniony kształt, zmieniony kolor i link do brakującego pliku (każdy przypadek sprawdzony na tymczasowej zmianie i cofnięty) — 6edbe9c
- [x] 4.3 Wszystkie testy i build przechodzą: `npm test`, `npm run build` — 6edbe9c

#### Manual

- [x] 4.4 Macierz stanów z „Testing Strategy” jest obejrzana na podglądzie w obu motywach, na komputerze i przy 390 px — 6edbe9c
