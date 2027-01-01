---
change_id: quiz-szlak-theme
title: Motyw „Szlak” (jasny i ciemny) z przełącznikiem dla widoku quizu i wyniku
status: archived
created: 2027-01-01
updated: 2027-01-01
archived_at: 2027-01-01T18:39:24Z
---

## Notes

widok /quiz/:id, motyw Szlak (petrol, jasny i ciemny), przelacznik motywu z zapamietaniem, tokeny w src/styles.scss

### Zakres i decyzje (2027-01-01)

- Jeden widok: `/quiz/:id` (pytanie, wynik, uzasadnienia). Pozostałe ekrany (lista, konta, moje wyniki, panel admina) dostają tylko nowe wartości globalnych tokenów.
- Kierunek „Szlak”: petrol, linia z punktem jak trasa na mapie (postęp pytań i słupki wyniku), zaokrąglone przyciski.
- Tryb ciemny: domyślnie za systemem, w nagłówku przełącznik system / jasny / ciemny.
- Font systemowy, bez nowych plików.
- Wariant kontraktu: istniejący system. Wartości żyją w `src/styles.scss` (`:root` i `prefers-color-scheme`) razem z klasami globalnymi; rozszerzamy go, bez nowej biblioteki.

### Paleta

Źródło: propozycja z sesji `/10x-ui` z 2027-01-01; kontrasty policzone wzorem WCAG.

| Token                               | Jasny     | Ciemny    |
| ----------------------------------- | --------- | --------- |
| `--bg`                              | `#f2f6f6` | `#0f191b` |
| `--surface`                         | `#ffffff` | `#182528` |
| `--text`                            | `#17282b` | `#e6f0f0` |
| `--muted`                           | `#526468` | `#9fb3b6` |
| `--border` (ozdobne)                | `#d3dfe0` | `#2c3e42` |
| `--border-strong` (nowy, kontrolki) | `#788c90` | `#64797d` |
| `--accent`                          | `#0f6470` | `#6cc5d0` |
| `--accent-hover` (nowy)             | `#0a4d57` | `#8fd6df` |
| `--accent-text`                     | `#ffffff` | `#0c1719` |
| `--track`                           | `#d6e2e3` | `#2c3e42` |
| `--ring` (nowy, fokus)              | `#17282b` | `#e6f0f0` |
| `--error-bg`                        | `#fbeaea` | `#3a1c1c` |
| `--error-text`                      | `#8a1c1c` | `#ffb3b3` |
| `--note-bg`                         | `#e2eeef` | `#1b3135` |

- Najniższy kontrast tekstu: 5,24:1 (jasny) i 6,24:1 (ciemny). Obramowanie kontrolek: co najmniej 3,24:1 i 3,43:1.
- `--ring` potrzebuje odstępu (`outline-offset`): na samym akcencie ma tylko 2,24:1 i 1,72:1.
- Do dodania także `color-scheme` oraz skala odstępów, promieni i pisma.

### Neutralność

- Jeden kolor słupka dla wszystkich partii; bez barw i logo partii.
- „Za”, „Przeciw” i „Wstrzymuję się” wyglądają tak samo; bez zieleni i czerwieni.
- Kolejność i remisy jak z API; bez wyróżniania „zwycięzcy”.

### Zapamiętywanie motywu

- W localStorage tylko nazwa motywu (jasny / ciemny), nigdy odpowiedzi ani wynik; „system” = brak wpisu.
- Polityka prywatności, pkt 6 (`src/app/legal/privacy-policy/privacy-policy.html:114-115`), mówi dziś, że nic nie zapisujemy w pamięci lokalnej. Trzeba zmienić tekst, ustawić `LEGAL_REVIEWED = false` i uzyskać przegląd właściciela; do tego czasu `check-go-live` blokuje wdrożenie.
- Testy z `watchStorageWrites` muszą dalej przechodzić: przepływy quizu i kont nic nie zapisują.
- Do rozstrzygnięcia w planie: czy podnieść `TERMS_VERSION` (front i API) oraz jak ustawić motyw przed pierwszym rysowaniem strony, żeby nie mignął zły kolor.

### Kandydaci na zarzuty (do potwierdzenia w `/10x-research`)

1. Brak komponentu: wiersz wyniku i słupek skopiowane w `quiz-run.scss:25-47,132-144` i `saved-result.scss:1-37`; zmiana w jednym miejscu rozjedzie dwa ekrany wyniku.
2. Brak tokenów: 38 wymiarów na sztywno w `quiz-run.scss`, 5 różnych promieni w aplikacji, własny `h1` w `quiz-run.scss:1-5`.
3. Brak tokenu kontrolek: przyciski i pola używają `--border` o kontraście 1,38:1 (jasny) i 1,33:1 (ciemny), więc granice odpowiedzi słabo widać.
4. Brak `color-scheme`: w trybie ciemnym natywne kontrolki (checkbox zgody, paski przewijania) mogą zostać jasne.
5. Przypadkowa architektura: postęp to tylko tekst (`quiz-run.html:172`), ładowanie to goły tekst (`:253`), a `quiz-run.ts` nie przenosi fokusu po pokazaniu wyniku. Przy okazji: „Odpowiedziałeś” (`:18`, `:44`) to forma męska.

### Zamknięcie

- PR 1 (fazy 1–4) scalony 2027-01-01 bez zrzutów w opisie: decyzja właściciela; stany z punktu 4.4 są sprawdzone na podglądzie.
- Poza planem: w wyniku przy każdym pytaniu jest wyraźnie oznaczona odpowiedź użytkownika (na prośbę właściciela).
