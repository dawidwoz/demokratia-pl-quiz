# Czytelny ekran wyniku: plan implementacji

## Overview

Wynik dostaje jedną siatkę, a komunikaty jedno miejsce pod nagłówkiem. Ta sama zasada komunikatów obejmuje potem pozostałe ekrany. Dowody: `research.md`.

## What We're NOT Doing

- Nie zmieniamy API, wzoru wyniku, kolejności partii, palety ani tekstów prawnych.
- Nie wyróżniamy żadnej partii.
- Nie przebudowujemy układu pozostałych ekranów.

## Phase 1: Wspólne miejsce na komunikaty

`src/app/ui/banners/`: `<app-banners>` układa komunikaty i przewija do nowego `alert` lub `status`, gdy jest poza ekranem. Nie przewija, gdy widok przeniósł fokus do błędnego pola. Kolejność: błędy, skutki działań, stałe informacje.

## Phase 2: Ekran wyniku

- Lewa kolumna: partie, pobieranie, zapis, dalsze kroki. Prawa: uzasadnienia. Na telefonie w tej samej kolejności.
- Obie kolumny mają nagłówek i jedną linię opisu, więc karty zaczynają się równo.
- Stanowiska w dwóch kolumnach: partia i treść. Zawinięty tekst pytania nie wchodzi pod znacznik.
- `ResultImage` zgłasza skutek przez `outcome`, a komunikat pokazuje strona.
- Po zapisie panel znika, więc fokus przechodzi na komunikat.

## Phase 3: Pozostałe ekrany

Konta, moje wyniki, zapisany wynik, lista quizów, panel admina, dokumenty prawne: tylko miejsce komunikatów.

## Phase 4: Stany i strażnik

Podgląd dostaje brakujące stany (obraz gotowy, quiz przykładowy). `npm run test:ui` odrzuca `.notice` poza `<app-banners>`. Zasada trafia do `CLAUDE.md`.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Wspólne miejsce na komunikaty

- [x] 1.1 Testy `app-banners`: przewija do nowego komunikatu, nie przewija przy błędnym polu

### Phase 2: Ekran wyniku

- [x] 2.1 Testy quizu i obrazu przechodzą
- [x] 2.2 Krawędzie i początki kart zmierzone w podglądzie, komputer i telefon

### Phase 3: Pozostałe ekrany

- [x] 3.1 Testy pozostałych ekranów przechodzą

### Phase 4: Stany i strażnik

- [x] 4.1 `npm test` i `npm run build` przechodzą
- [x] 4.2 Strażnik odrzuca `.notice` poza `<app-banners>`
- [x] 4.3 Podgląd sprawdzony w obu motywach, komputer i 390 px
- [ ] 4.4 Przegląd właściciela
