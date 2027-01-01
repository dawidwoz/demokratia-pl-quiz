# Motyw „Szlak” dla quizu i wyniku: brief planu

> Pełny plan: `context/changes/quiz-szlak-theme/plan.md`
> Research: `context/changes/quiz-szlak-theme/research.md`

## What & Why

Quiz dostaje własny wygląd „Szlak”: petrol i linia z punktem jak trasa na mapie, w wersji jasnej i ciemnej, z przełącznikiem. Dziś widok wygląda jak domyślny formularz, granice przycisków słabo widać, a niebieski akcent łatwo skojarzyć z partiami. Przy okazji zamykamy pięć zarzutów z audytu.

## Starting Point

Kolory mają jedno źródło (`src/styles.scss`), więc paletę zmienia się w jednym pliku. Brakuje jednak wspólnych komponentów, tokenów kontrolek i sposobu na wymuszenie motywu, a lista partii istnieje w dwóch kopiach.

## Desired End State

Użytkownik widzi na trasie, gdzie jest w quizie, a wynik to jedna czytelna lista partii; na komputerze obok niej stoją uzasadnienia. Strona idzie za motywem systemu albo za wyborem z nagłówka, który pamięta. Każdy stan widoku można obejrzeć na jednej stronie deweloperskiej.

## Key Decisions Made

| Decyzja           | Wybór                                     | Dlaczego                                         | Źródło    |
| ----------------- | ----------------------------------------- | ------------------------------------------------ | --------- |
| Kierunek i paleta | „Szlak”, petrol, font systemowy           | Wybór z trzech makiet; kontrasty policzone       | change.md |
| Zapis kolorów     | `light-dark()` i `color-scheme`           | Każdy kolor raz, przełącznik zmienia jedną rzecz | Plan      |
| Punkt na trasie   | Pozycja w quizie, nie liczba odpowiedzi   | Zgadza się z „Pytanie 7 z 20”                    | Plan      |
| Lista partii      | Jedna karta, wspólny komponent            | Łatwiej porównać, mniej przewijania              | Plan      |
| Komputer          | Wynik w dwóch kolumnach, pytania w jednej | Mniej przewijania uzasadnień                     | Plan      |
| Animacja          | Tylko postęp w quizie, ok. 0,2 s          | Wynik nie ma przypominać wyścigu partii          | Plan      |
| Przełącznik       | Jeden przycisk: system, jasny, ciemny     | Najmniej miejsca w nagłówku                      | Plan      |
| Zapamiętanie      | Tak, w pamięci przeglądarki               | Wygoda; wymaga zmiany polityki                   | change.md |
| Wersja regulaminu | Zostaje „2”                               | Jak przy dopisaniu roli konta                    | Plan      |
| Podział           | Dwa PR-y                                  | Przegląd tekstu nie wstrzymuje wyglądu           | Plan      |
| Podgląd stanów    | Strona tylko przy `npm start`             | Prawdziwy widok bez nowych narzędzi              | Plan      |
| Strażnik          | Zasada w `CLAUDE.md` i test w `npm test`  | CI odrzuci zły kolor i słaby kontrast            | Plan      |
| „Odpowiedziałeś”  | Forma neutralna                           | Te pliki i tak zmieniamy                         | Plan      |

## Scope

**In scope:**

- widok `/quiz/:id` we wszystkich stanach
- globalne tokeny i klasy
- lista partii w zapisanym wyniku
- przełącznik motywu i punkt 6 polityki prywatności

**Out of scope:**

- układ pozostałych ekranów (dostają tylko nowe kolory i kontrolki)
- API, baza i wzór wyniku
- nowe zależności, Playwright, własny font
- synchronizacja motywu między kartami lub z kontem

## Architecture / Approach

Tokeny w `src/styles.scss` zachowują nazwy, więc inne ekrany przejmują paletę bez edycji. W `src/app/ui/` powstają dwa komponenty: linia trasy i lista partii. Przełącznik ustawia atrybut na `<html>`, ten zmienia `color-scheme`, a `light-dark()` robi resztę. Krótki skrypt w `index.html` ustawia zapisany motyw przed pierwszym rysowaniem.

## Phases at a Glance

| Faza                         | Co daje                                                  | Główne ryzyko                                             |
| ---------------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| 1. Podgląd stanów i strażnik | Strona ze wszystkimi stanami i test kolorów              | Podgląd trafi do produkcji (sprawdza to kryterium builda) |
| 2. Tokeny                    | Nowe kolory i kontrolki w całej aplikacji                | Zmiana widoczna też w panelu admina i formularzach        |
| 3. Komponenty i widok        | Trasa, jedna karta, dwie kolumny                         | Dwa układy wyniku do sprawdzenia                          |
| 4. Stany i zasada            | Fokus, błędy, ładowanie, wpis w `CLAUDE.md`; koniec PR 1 | Stany łatwo pominąć przy sprawdzaniu                      |
| 5. Przełącznik i polityka    | Przycisk z pamięcią i nowy tekst; PR 2                   | Scalenie bez zatwierdzonego tekstu blokuje wdrożenia      |

**Prerequisites:** dokończona gałąź `s-05-close-plan`; nowa gałąź z `main`; do faz 2–4 konto testowe i lokalne API.
**Estimated effort:** 5 faz w 2 PR-ach; po każdej fazie potrzebne jest Twoje ręczne potwierdzenie.

## Open Risks & Assumptions

- Petrol leży między niebieskim a zielonym, więc jest mniej neutralny niż grafit. To świadomy wybór.
- Zakładamy, że hosting nie dodaje nagłówka blokującego skrypt w `index.html`. W repo go nie ma; na serwerze nie sprawdzono.
- Jeden przycisk nie pokazuje wszystkich opcji naraz; pomaga opis w dymku i dla czytników.

## Success Criteria (Summary)

- Quiz i wynik są czytelne i spójne w obu motywach, na telefonie i komputerze.
- Cały przepływ działa samą klawiaturą, a błędy mówią, co się stało.
- Wybrany motyw przetrwa odświeżenie, a polityka prywatności opisuje to zgodnie z prawdą.
