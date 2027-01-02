---
date: 2027-01-02T15:04:11+01:00
researcher: Dawid Wozniak (Claude Code)
git_commit: 8c0f33358a07c57a69486229c605ab330f31e705
branch: feat/result-screen-readability
repository: demokratia-pl-quiz
topic: 'Logo w nagłówku i ikona karty: audyt tokenów, komponentów i formatów ikon'
tags: [research, codebase, app-header, favicon, design-tokens, ui]
status: complete
last_updated: 2027-01-02
last_updated_by: Dawid Wozniak (Claude Code)
last_updated_note: 'Decyzje z planowania: nowy znak, obraz wyniku w zakresie, gałąź rozstrzygnięta'
---

# Research: logo w nagłówku i ikona karty

Metadane (data, autor, commit, gałąź) są w nagłówku. W chwili audytu niezacommitowany był tylko folder tej zmiany; pliki w `src/` odpowiadały commitowi z nagłówka.

> **Po planowaniu (2027-01-02):** znak to teraz „łagodna fala”, więc kod SVG i uwagi o kształcie poniżej dotyczą poprzedniego szkicu. Zarzut 5 wszedł do zakresu. Oba pytania otwarte są rozstrzygnięte. Aktualny znak i zakres: `change.md` i `plan.md`.

## Research Question

Audyt nagłówka aplikacji i ikony karty w obie strony (źródło → widoki, widoki → źródło), potwierdzenie kandydatów na zarzuty z `change.md` oraz ustalenie, jakich formatów i rozmiarów ikon potrzebuje `index.html`.

## Summary

- Trzy zarzuty w zakresie są potwierdzone: domyślna ikona Angulara, marka bez komponentu, link marki bez hover. Dwa odłożone także istnieją.
- Doszedł czwarty zarzut: strażnik kolorów nie zobaczy logo ani ikony, jeśli trafią do `public/` lub do szablonu w pliku `.ts`.
- Nowe tokeny nie są potrzebne. Nagłówek bierze znak z `--accent`; kontrast tej pary na `--surface` pilnuje już `npm run test:ui`.
- Ikona: trzy pliki, `favicon.ico`, `icon.svg` i `apple-touch-icon.png` (180×180). Manifest nie jest potrzebny, bo to nie PWA.
- Dwie poprawki do szkicu z `change.md`: bez skalowania `.9` w kaflu (linie są wtedy ostrzejsze) i bez wypełnienia pierścienia (znak działa na każdym tle).

## Charges

| #   | Kategoria                 | Zarzut                                                                | Dowód                                                                                                | Skutek dla użytkownika                                                       | Decyzja                                                                           |
| --- | ------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | Przypadkowa architektura  | Ikona karty pochodzi ze startera Angulara                             | `src/index.html:17`; `public/favicon.ico` ma jeden commit w historii, `5118c9f` (scaffold)           | Nie da się znaleźć quizu wśród kart i zakładek; strona wygląda na niegotową  | w zakresie                                                                        |
| 2   | Brak wspólnego komponentu | Marka to goły tekst, w `src/app/ui/` nie ma logo                      | `src/app/app.html:2`; `src/app/ui/` zawiera `banners`, `party-results`, `result-image`, `route-line` | Nagłówek i karta nie mają wspólnego znaku, więc nic nie łączy ich z serwisem | w zakresie                                                                        |
| 3   | Brak stanu                | Link marki nie ma hover, a obok przycisk motywu ma                    | `src/app/app.scss:10-17` wobec `src/app/app.scss:41-43`                                              | Nic poza kursorem nie mówi, że marka prowadzi na stronę główną               | w zakresie                                                                        |
| 4   | Przypadkowa architektura  | Strażnik kolorów nie obejmuje `public/` ani szablonów w plikach `.ts` | `scripts/check-ui-tokens.mjs:7` i filtr `/\.(scss\|html)$/` w `src/app`                              | Po zmianie palety ikona i logo mogą po cichu zostać w starym kolorze         | w zakresie                                                                        |
| 5   | Brak wspólnego komponentu | Pobierany obraz wyniku pokazuje markę jako tekst                      | `src/app/ui/result-image/result-image-layout.ts:108`                                                 | Udostępniony obraz nie niesie znaku                                          | odłożony: osobny widok na canvasie, potrzebuje nowego rodzaju elementu w układzie |
| 6   | Brak tokenów              | Wymiary poza skalą w nawigacji, treści i stopce                       | `src/app/app.scss:24-25`, `:99`, `:106-107`, `:109`                                                  | Drobne różnice odstępów między częściami strony                              | odłożony: nie dotyczy marki, a zmieniłby wygląd każdej strony                     |

## Detailed Findings

### Źródło → widoki

- Wartości żyją w `src/styles.scss`. `src/app/app.scss` używa `var(--...)` 13 razy i nie ma w nim ani w `app.html` literałów kolorów (skan: 0 i 0).
- Styl `.brand` (`src/app/app.scss:10-17`) bierze odstęp i kolor z tokenów. Literały to `margin-right: auto` i `font-weight: 700`, które nie mają tokenów.
- Para `--accent` na `--surface` ma w strażniku próg 4,5:1, a `--accent-text` na `--accent` też 4,5:1 (tablica `PAIRS` w `scripts/check-ui-tokens.mjs`). Znak w nagłówku i biały znak na kaflu mieszczą się więc w już pilnowanych parach.
- Nagłówek jest wspólny dla wszystkich tras, bo stoi w `App` nad `router-outlet` (`src/app/app.html`). Widać go także na `/dev/podglad`, ale strona podglądu nie ma osobnego miejsca na logo (`src/app/dev-preview/dev-preview.html`, sekcja „Kontrolki”).

### Widok → źródło

- Jedyny dziś SVG w szablonach to ikona motywu (`src/app/app.html:32`): kod w szablonie, `aria-hidden="true"`, kolor przez `currentColor` w SCSS. To wzór dla logo.
- Nazwa zostaje tekstem obok znaku, więc znak może być ozdobny (`aria-hidden`). Test `src/app/app.spec.ts:36` sprawdza, że `.brand` zawiera „Z kim mi po drodze”, i powinien przejść bez zmian.
- Osadzenie ikony przez `<img>` nie pasuje: plik w `<img>` nie widzi tokenów strony ani przełącznika motywu (`data-theme` na `<html>`).

### Wymiary nagłówka

Warunki: lokalna aplikacja, strona główna, bez logowania, motyw ciemny (za systemem).

| Szerokość | Nagłówek | Link marki | Tekst marki |
| --------- | -------- | ---------- | ----------- |
| 1280 px   | 61 px    | 147×32 px  | 147 px      |
| 390 px    | 97 px    | 358×32 px  | 147 px      |

- Na komputerze wysokość wyznacza przycisk motywu (44 px), więc znak 32 px z obecnym odstępem linku (razem 40 px) jej nie zmieni.
- Przy 390 px marka stoi w osobnym wierszu. Znak 32 px podniósłby nagłówek z 97 do 105 px (wyliczone), a znak 24 px nie zmieni wysokości. Miejsca w poziomie jest dość: 32 + 8 + 147 = 187 px z 358 px.

### Znak: poprawki do szkicu

Obejrzane w Edge przy skali 1×, kafel 16 i 32 px.

- **Bez `scale(.9)`.** W szkicu z `change.md` linie wypadają między pikselami i poziome odcinki są rozmyte. W skali 1 poziome linie trafiają w piksele przy 32 px, a przy 16 px tylko środkowa (dwie pozostałe wypadają w połowie piksela). Na podglądzie oba rozmiary są mimo to ostrzejsze niż w szkicu. Margines do krawędzi kafla to wtedy co najmniej 1,25 z 32.
- **Bez wypełnienia pierścienia.** Linia skrócona do `H19.5` kończy się pod obrysem pierścienia (zaokrąglony koniec sięga x = 21,5, a otwór zaczyna się od x = 21,75). `fill="none"` wystarcza, więc znak nie zależy od `--surface`.

Poprawiony znak, `viewBox="0 0 32 32"`; zastępuje kod z `change.md`:

```svg
<path d="M7.5 25H19.5A4.5 4.5 0 0 0 19.5 16H12.5A4.5 4.5 0 0 1 12.5 7H19.5" fill="none" stroke="LINIA" stroke-width="4" stroke-linecap="round" />
<circle cx="24" cy="7" r="4" fill="none" stroke="LINIA" stroke-width="3.5" />
<circle cx="7.5" cy="25" r="3.25" fill="LINIA" />
```

Przy 16 px znak przypomina literę „S”. To skutek kształtu, nie błąd rysowania.

### Ikona karty: formaty

Obecny `favicon.ico` ma 15 086 bajtów i trzy rozmiary: 48, 32 i 16 px. `index.html` ma jeden link do ikony.

| Plik                          | Rozmiar       | Po co                                                                                       |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------- |
| `public/favicon.ico`          | 32×32 i 16×16 | Starsze przeglądarki i programy, które same pytają o `/favicon.ico`                         |
| `public/icon.svg`             | wektor        | Ostra ikona w przeglądarkach obsługujących SVG; Safari od wersji 26                         |
| `public/apple-touch-icon.png` | 180×180       | Ekran główny iPhone'a; znak z marginesem 20 px, tło pełne bez zaokrągleń (zaokrągla system) |

```html
<link rel="icon" href="favicon.ico" sizes="32x32" />
<link rel="icon" href="icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="apple-touch-icon.png" />
```

- `sizes="32x32"` przy ICO obchodzi błąd Chrome, który wybierał ICO zamiast SVG. Starsza rada `sizes="any"` powodowała pobieranie obu plików (Evil Martians, zmiana z 2023).
- Kafel ma własne tło, więc plik SVG nie potrzebuje reguły dla ciemnego motywu. To dobrze, bo zgłoszenie WebKit 309949 opisuje Safari 26.3, które takich reguł w ikonach nie respektuje.
- Manifest: ten sam poradnik w skrócie każe go dodać przy PWA, a w kroku 6 pokazuje go także dla zwykłej strony. Aplikacja nie jest PWA (brak manifestu i service workera w `src/`, `public/`, `angular.json`), więc go pomijamy.

### Budowanie i wdrożenie

- Cały `public/` trafia do builda (`angular.json`, `assets`), a wdrożenie kopiuje build przez `rsync --delete` (`.github/workflows/deploy-vhpl.yml`, krok „Sync SPA into the document root”). Nowe pliki nie wymagają zmian w konfiguracji.
- Pliki z `public/` nie dostają skrótu w nazwie. Przeglądarka może więc przez jakiś czas pokazywać starą ikonę po wdrożeniu.
- `deploy/vhpl/.htaccess` odsyła nieistniejące ścieżki do `index.html`. Z reguł wynika, że prośba o brakujący `apple-touch-icon.png` dostaje dziś HTML; na hoście tego nie sprawdzono.
- W `node_modules` nie ma bibliotek do obrazów (szukane: sharp, canvas, svgo, png-to-ico, resvg, puppeteer, playwright). PNG i ICO można raz wygenerować z `icon.svg` przeglądarką i zacommitować, bez nowej zależności.

## Code References

- `src/app/app.html:2` – marka jako link z tekstem
- `src/app/app.html:32` – wzór ikony SVG w szablonie
- `src/app/app.scss:10-17` – styl `.brand`; `:70-77` – marka w osobnym wierszu na telefonie
- `src/index.html:17` – link do ikony
- `src/app/app.spec.ts:36` – test nazwy w marce
- `scripts/check-ui-tokens.mjs` – strażnik kolorów i kontrastu

## Architecture Insights

- Ten sam kształt będzie w dwóch miejscach: w komponencie logo i w `public/icon.svg`. Strażnik może porównać obie wersje oraz sprawdzić, że kolory w `icon.svg` to jasne wartości `--accent` i `--accent-text`. To zamyka zarzut 4 bez nowego narzędzia.
- Komponent logo powinien mieć szablon w pliku `.html` i style w `.scss`, bo tylko takie pliki czyta strażnik.

## Historical Context (from prior changes)

- `context/archive/2027-01-01-quiz-szlak-theme/change.md` – kierunek „Szlak” (petrol, linia z punktem jak trasa) i zasady neutralności: bez barw i logo partii. Własne logo serwisu ich nie narusza.
- `context/archive/2027-01-01-quiz-szlak-theme/plan.md:319` – ikona motywu to SVG w kodzie, w kolorze tekstu. Logo idzie tą samą drogą, ale w `--accent`.

## Related Research

- `context/archive/2027-01-01-quiz-szlak-theme/research.md` – audyt tokenów i nagłówka sprzed motywu
- `context/changes/result-screen-readability/research.md` – dotyczy ekranu wyniku, nie nagłówka

## Open Questions

1. Rozmiar znaku na telefonie: 24 px (wysokość nagłówka bez zmian) czy 32 px (nagłówek wyższy o 8 px). Rozstrzygnięte: 24 px na telefonie, 32 px na komputerze.
2. Gałąź: `feat/result-screen-readability` zmienia już `scripts/check-ui-tokens.mjs` i `CLAUDE.md`, które ta zmiana też ruszy. Rozstrzygnięte: PR 31 z tamtej gałęzi jest scalony, więc ta zmiana zaczyna się od `origin/main`.

## Sources

- [How to Favicon in 2026, Evil Martians](https://evilmartians.com/chronicles/how-to-favicon-in-six-files-that-fit-most-needs)
- [Safari 26 release notes, Apple](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes.md)
- [WebKit Bugzilla 309949](https://bugs.webkit.org/show_bug.cgi?id=309949)
