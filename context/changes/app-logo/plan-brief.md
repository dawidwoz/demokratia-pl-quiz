# Logo w nagłówku, na karcie i na obrazie wyniku: brief planu

> Pełny plan: `context/changes/app-logo/plan.md`
> Research: `context/changes/app-logo/research.md`

## What & Why

Serwis dostaje własny znak zamiast samego tekstu i ikony Angulara. Dzięki temu quiz da się znaleźć wśród kart, a nagłówek, karta i udostępniany obraz wyniku wyglądają jak jeden serwis.

## Starting Point

Marka to link z tekstem bez stylu hover, a `favicon.ico` pochodzi ze startera. Kolory mają jedno źródło w `src/styles.scss`, ale strażnik nie sprawdza plików w `public/`.

## Desired End State

Każda strona ma w nagłówku znak i nazwę. Karta i skrót na telefonie pokazują ten sam znak na petrolu, a pobrany obraz wyniku ma go przed nazwą. Testy nie przejdą, gdy ikona SVG rozjedzie się z logo.

## Key Decisions Made

| Decyzja             | Wybór                                          | Dlaczego                                                        | Źródło   |
| ------------------- | ---------------------------------------------- | --------------------------------------------------------------- | -------- |
| Znak                | „Łagodna fala”: start, podwójny łuk, pierścień | Przypomina trasę na mapie i mniej literę „S” niż pierwszy szkic | Plan     |
| Nazwa               | Zostaje jako tekst obok znaku                  | Większość stron nie pokazuje jej nigdzie indziej na górze       | Change   |
| Rozmiar             | 32 px, a na telefonie 24 px                    | Wysokość nagłówka się nie zmienia                               | Plan     |
| Hover               | Tylko kolor, bez podkreślenia                  | Marka dalej wygląda jak logo                                    | Plan     |
| Obraz wyniku        | W tej zmianie, jako osobna faza                | Znak ma być tam, gdzie ludzie udostępniają wyniki               | Plan     |
| Formaty ikon        | SVG, ICO (32 i 16), PNG 180×180                | Wystarczają zwykłej stronie, bez manifestu                      | Research |
| Pliki PNG i ICO     | Zrobione raz, kroki zapisane                   | Zmieniają się rzadko, więc skrypt się nie opłaca                | Plan     |
| Stara ikona w cache | Akceptujemy                                    | Proste nazwy plików, bez ręcznego wersjonowania                 | Plan     |

## Scope

**In scope:** komponent logo, nagłówek, trzy pliki ikon, obraz wyniku, strażnik, podgląd stanów, zasada w `CLAUDE.md`.

**Out of scope:** paleta, układ nagłówka, manifest, `theme-color`, nowe zależności, wymiary poza skalą w stopce i nawigacji.

## Architecture / Approach

Kształt jest w stałej `LOGO_MARK`, którą czytają komponent `<app-logo>` i rysowanie obrazu. Jedyna druga kopia to `public/icon.svg`, a `npm run test:ui` porównuje ją ze stałą i z tokenami. Kolor nadaje miejsce użycia.

## Phases at a Glance

| Faza                          | Co daje                                      | Główne ryzyko                                  |
| ----------------------------- | -------------------------------------------- | ---------------------------------------------- |
| 1. Logo w nagłówku            | Znak i nazwa z hover i fokusem               | Ciasny nagłówek zalogowanej osoby na telefonie |
| 2. Ikona karty i telefonu     | Trzy pliki ikon i linki                      | Przeglądarka wybierze ICO zamiast SVG          |
| 3. Logo na obrazie wyniku     | Znak na pobieranym PNG                       | Stan canvasu przesunie dalsze elementy         |
| 4. Strażnik, podgląd i zasada | Kontrola zgodności i wskazówka na przyszłość | ICO i PNG zostają poza kontrolą                |

**Prerequisites:** nowa gałąź `feat/app-logo` z `origin/main` (PR 31 jest scalony).
**Estimated effort:** jedna sesja, cztery fazy, jeden PR.

## Open Risks & Assumptions

- Hover tylko kolorem jest subtelny: kontrast nazwy przed i po to 1,61:1 (jasny) i 1,41:1 (ciemny). Właściciel wybrał go świadomie.
- Przy 16 px fala nadal trochę przypomina „S”.
- Strażnik nie czyta ICO ani PNG; po zmianie znaku trzeba je odświeżyć ręcznie.

## Success Criteria (Summary)

- Quiz da się poznać po ikonie wśród innych kart.
- Logo jest czytelne w obu motywach, na komputerze i telefonie, a nagłówek nie urósł.
- Pobrany obraz wyniku ma znak, a reszta obrazu się nie zmieniła.
