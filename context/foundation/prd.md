---
project: "Z kim mi po drodze"
version: 1
status: draft
created: 2026-10-03
context_type: greenfield
product_type: web-app
target_scale:
  users: medium                # min 5, średnio 20, max 50 (podane przez użytkownika)
  qps: # TODO: target_scale.qps — see Open Questions
  data_volume: # TODO: target_scale.data_volume — see Open Questions
timeline_budget:
  mvp_weeks: 5                 # szacunek użytkownika: 4–5 tygodni; zapisano górną granicę
  hard_deadline: 2026-12-06    # cel MVP (decyzja użytkownika 2026-11-03); wcześniejszy termin 2026-11-04 uznany za nieosiągalny
  after_hours_only: true
---

# Z kim mi po drodze — PRD

## Vision & Problem Statement

Wyborca szukający partii zgodnej ze swoimi poglądami nie ma dobrego sposobu, by ją znaleźć. Dane o faktycznym zachowaniu partii (głosowania w Sejmie) są publiczne, ale nieczytelne dla zwykłego człowieka; porównywanie ich z deklaracjami i programami to paraliż decyzyjny. Dziś wyborca korzysta z narzędzi bez AI albo robi to sam, manualnie; koszt to błędny wybór, czas, rezygnacja z głosowania i niedokładny wybór.

Zgodność z partią jest liczona z faktycznych głosowań w Sejmie, a nie tylko z deklaracji.

## User & Persona

Główna persona: niezdecydowany wyborca w okresie wyborczym — osoba uprawniona do głosowania, która jeszcze nie wie, na kogo zagłosuje.

Moment: okres wyborczy, gdy musi zdecydować, na kogo głosować.

## Success Criteria

### Primary
- Użytkownik (także bez konta) wybiera quiz, rozwiązuje co najmniej 8 pytań (bez górnego limitu) i otrzymuje wynik zgodności z partiami (przepływ 1–4 działa od początku do końca).

Pierwszy przepływ MVP (zablokowany przez użytkownika):

1. Wejście na podrodze.demokratia.pl
2. Wybór quizu
3. Rozwiązanie quizu (co najmniej 8 pytań, bez górnego limitu)
4. Otrzymanie wyniku
5. (opcjonalnie) Pobranie pliku graficznego z rezultatem, także bez konta (zmiana 2027-01-02, zob. FR-008)
6. (opcjonalnie) Zapisanie wyniku quizu na koncie
7. (opcjonalnie) Porównanie wyniku z innymi uczestnikami, jeśli użytkownik jest zarejestrowany

### Secondary
- Eksport wyniku do pliku graficznego (krok 5).
- Porównanie z innymi uczestnikami (krok 7, FR-007) — obniżone do nice-to-have przy ponownej ocenie harmonogramu.
- Nice-to-have w FR: zapis odpowiedzi razem z wynikiem (FR-006), eksport PNG (FR-008), AI do szkiców uzasadnień (FR-011).

### Guardrails
- Każde stanowisko partii ma wskazane źródło.
- Neutralność wobec partii: wszystkie partie liczone tym samym algorytmem i na tych samych zasadach.
- Prywatność wyników użytkownika.

## User Stories

### US-01: Anonimowy użytkownik rozwiązuje quiz i widzi wynik

- **Given** odwiedzający podrodze.demokratia.pl bez konta
- **When** wybiera quiz i odpowiada na pytania (quiz ma co najmniej 8 pytań, bez górnego limitu)
- **Then** widzi swój wynik: zgodność z każdą partią

#### Acceptance Criteria
- Wynik jest widoczny bez logowania.
- Źródło pytania jest widoczne przy każdym pytaniu.
- Wynik pokazuje zgodność z każdą partią z quizu.
- Użytkownik może pominąć pytanie.

## Functional Requirements

### Konta
- FR-001: User can register an account and log in. Priority: must-have
  > Socrates: Counter-argument considered: "konto odstrasza niezdecydowanego wyborcę." Resolution: FR bez zmian; konto pozostaje opcjonalne dla quizu (quiz bez konta, konto tylko do zapisu/eksportu/porównania).
  > Zmiana (S-08, 2027-01-02): eksport nie wymaga już konta, zob. FR-008.

### Quiz i wynik
- FR-002: User (including anonymous) can take a quiz chosen from a list of quizzes. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-003: User can see their agreement with each party after finishing a quiz. Priority: must-have
  > Socrates: Counter-argument considered: "procent zgodności daje fałszywą precyzję." Resolution: FR bez zmian; sposób prezentacji wyniku do rozstrzygnięcia przy Business Logic / Open Questions.
- FR-004: Everyone can see the source for a question. Priority: must-have
  > Socrates: Counter-argument considered: "wymuszanie źródła blokuje dodawanie pytań." Resolution: FR bez zmian; zgodne z guardrailem (każde stanowisko ma źródło).

### Zapis i porównanie (wymagają konta), eksport (bez konta)
- FR-005: Logged-in user can save their quiz result. Priority: must-have
  > Socrates: Counter-argument considered: "wynik bez odpowiedzi jest bezużyteczny po czasie." Resolution: FR bez zmian; zapis odpowiedzi to osobny FR-006 (nice-to-have).
- FR-006: Logged-in user can save their quiz result together with their answers. Priority: nice-to-have
  > Socrates: Counter-argument considered: "bez odpowiedzi FR-007 (porównanie) nie zadziała." Resolution: sprzeczność rozwiązana przez przeformułowanie FR-007 na porównanie wyników; FR-006 zostaje nice-to-have.
- FR-007: Logged-in user can compare their results (agreement with parties) with others (stats). Priority: nice-to-have
  > Socrates: Counter-argument considered: "porównanie wymaga zapisanych odpowiedzi i zgody na prywatność." Resolution: FR zmieniony — porównanie dotyczy wyników (zgodności z partiami), nie odpowiedzi (wcześniej: "compare their answers with others"). Zasady prywatności porównań nadal otwarte.
  > Harmonogram (2026-10-03): priorytet obniżony z must-have do nice-to-have, aby zmieścić się w terminie 4 XI.
- FR-008: User (including anonymous) can export their result as a PNG image. Priority: nice-to-have
  > Socrates: Counter-argument considered: "eksport za kontem odstrasza chętnych do udostępnienia." Resolution: FR bez zmian; wymóg konta zachowany (zgodnie z wcześniejszą decyzją o modelu dostępu).
  > Zmiana (S-08, 2027-01-02): decyzją użytkownika eksport nie wymaga konta (wcześniej: "Logged-in user"). Dane z obrazu są już na ekranie, a zalogowanie się na stronie wyniku kasuje ten wynik. Obraz powstaje w przeglądarce i nie trafia na serwer.

### Admin
- FR-009: Admin can add and modify quizzes. Priority: must-have
  > Socrates: Counter-argument considered: "panel admina można zastąpić prostszym wprowadzaniem danych." Resolution: FR bez zmian; w kontroli krzyżowej rozstrzygnięto, że MVP ma pełny panel admina w aplikacji.
- FR-010: Admin can add and modify party positions with a source. Priority: must-have
  > Socrates: Counter-argument considered: "weryfikacja stanowisk z deklaracji bywa subiektywna." Resolution: FR bez zmian; kryteria weryfikacji deklaracji ustalono 2027-01-02 (zob. Open Question 1).
- FR-011: Admin can use AI to draft vote summaries and justifications, and must approve them before publication. Priority: nice-to-have
  > Socrates: Counter-argument considered: "AI może wprowadzić błędne lub stronnicze uzasadnienia." Resolution: FR zawiera wymóg zatwierdzenia przez admina przed publikacją; nice-to-have, poza rdzeniem MVP.

## Non-Functional Requirements

- Odpowiedzi użytkownika bez konta nie są trwale zapisywane: po zakończeniu quizu w danych operatora nie zostaje ślad odpowiedzi tej osoby.
- Użytkownik może usunąć swoje konto wraz ze wszystkimi wynikami.
- Zapisane wyniki widzi wyłącznie ich właściciel; inni użytkownicy widzą co najwyżej zagregowane statystyki (por. FR-007), nigdy cudze indywidualne wyniki.
- Produkt jest w pełni użyteczny na dwóch ostatnich wersjach głównych przeglądarek, także mobilnych.
- Wynik zgodności pojawia się w czasie < 2 s po odpowiedzi na ostatnie pytanie.
- Quiz i wynik działają także wtedy, gdy API Sejmu jest niedostępne.
- Każde pokazane stanowisko partii ma widoczną datę źródła lub głosowania.

## Business Logic

Aplikacja liczy dla każdej partii ważoną zgodność między odpowiedziami użytkownika (za / przeciw / wstrzymuję się) a stanowiskiem partii — ustalonym z większości klubu w głosowaniach Sejmu albo z jej deklaracji, zawsze z uzasadnieniem pokazanym użytkownikowi — i pokazuje wynik tylko wtedy, gdy użytkownik odpowiedział na co najmniej połowę pytań.

**Wejścia.** Odpowiedzi użytkownika na pytania quizu (za / przeciw / wstrzymuję się; pytanie można pominąć); stanowiska partii wobec tych pytań wraz ze źródłem i uzasadnieniem; waga ważności każdego pytania (skala 1–3), ustalana przez admina przy tworzeniu pytania.

**Waga pytania (S-05, 2027-01-01).** Domyślnie 2. Wagę 1 lub 3 admin wybiera tylko ze względu na skutki dla obywateli, nigdy ze względu na stanowiska partii. Panel przypomina o tym przy wyborze wagi.

**Stanowisko partii.** Dla pytań opartych na głosowaniach Sejmu stanowiskiem klubu jest większość klubu; gdy większość wstrzymała się, wstrzymanie jest osobnym stanowiskiem; przy podziale klubu po równo (np. 50/50) klub nie ma stanowiska i pytanie nie liczy się dla tej partii. Dla pytań opartych na deklaracjach stanowisko pochodzi z deklaracji. W obu przypadkach użytkownik widzi uzasadnienie.

**Stanowiska i partie w panelu (S-06, 2027-01-02).** Stanowisko z głosowania wymaga ponad połowy całego klubu, a nieobecni też się liczą (ustalone w S-02); jeśli żadna opcja nie ma ponad połowy, klub nie ma stanowiska. Stanowisko z deklaracji wymaga wyraźnej wypowiedzi partii w tej sprawie, z linkiem do źródła. Admin wpisuje gotowe stanowisko (za / przeciw / wstrzymuję się / brak) z uzasadnieniem, źródłem i datą. Panel przypomina o tych zasadach, ale ich nie sprawdza i nie zapisuje liczby głosów. Partie można dodawać i zmieniać ich nazwy, nie można ich usuwać. Nowa nazwa pojawia się od razu we wszystkich quizach, a zapisane wyniki zachowują starą.

**Wynik.** Zgodność z każdą partią z quizu: suma wag pytań ze zgodną odpowiedzią podzielona przez sumę wag pytań, na które użytkownik odpowiedział i dla których partia ma stanowisko. Zgodność pełna = ta sama odpowiedź (za / przeciw / wstrzymuję się); rozbieżność za↔wstrzymuję się liczy się jako 0,25 pełnej zgodności; za↔przeciw = 0. Pominięte pytania nie biorą udziału w wyniku. Jeśli użytkownik pominął więcej niż połowę pytań, wynik nie jest pokazywany (brak wyniku).

**Doprecyzowania (S-01, 2026-11-11).** Odpowiedź „wstrzymuję się” liczy się jako odpowiedź (nie jako pominięcie); wynik wymaga co najmniej połowy odpowiedzi (dla 8 pytań: 4, dla 9: 5). Rozbieżność przeciw↔wstrzymuję się liczy się, symetrycznie do za↔wstrzymuję się, jako 0,25 pełnej zgodności. Partia, która nie ma stanowiska w żadnym z pytań, na które użytkownik odpowiedział, nie dostaje liczby: pokazujemy „brak danych”, a nie 0%. Wynik pokazujemy jako zaokrąglony do całości procent (połowa w górę) wraz z liczbą pytań, na której się opiera („na podstawie k z M pytań”, gdzie M to liczba pytań, na które użytkownik odpowiedział, a k to liczba z nich, w których partia ma stanowisko), co częściowo odpowiada na pytanie otwarte 7.

**Publikacja quizu (S-05, 2027-01-01).** Nowy quiz jest wersją roboczą, niewidoczną dla użytkowników, dopóki admin go nie opublikuje. Opublikować można quiz, który ma co najmniej 8 pytań i 2 partie, każde pytanie ma stanowisko co najmniej jednej partii z quizu, a każda partia ma stanowisko w co najmniej jednym pytaniu. W opublikowanym quizie można zmieniać treść, źródła, wagi i kolejność pytań; dodanie lub usunięcie pytania i zmiana partii wymagają wycofania z publikacji. Można też dodawać, zmieniać i usuwać stanowiska partii, oprócz ostatniego stanowiska w pytaniu i ostatniego stanowiska partii (S-06, 2027-01-02). Quizu nie można usunąć, można go tylko wycofać.

## Access Control

Dwie role: **użytkownik** i **admin**.

- Quiz jest dostępny **bez konta** (anonimowo).
- **Konto jest potrzebne**, aby: zapisywać swoje wyniki oraz (opcjonalnie) porównywać się z innymi. Eksport wyniku do obrazu nie wymaga konta (S-08, 2027-01-02).
- **Admin** zarządza pytaniami i stanowiskami partii ze wskazaniem źródła.
- Rolę admina, także pierwszemu adminowi, nadaje i odbiera tylko skrypt `api/scripts/set-admin.js`, uruchamiany na produkcji ręcznym workflow GitHub „Set admin role” (S-05, 2027-01-01). Panel nie zarządza rolami. Może to zrobić każdy, kto ma prawo uruchamiać workflow w repozytorium; zastępuje to w MVP zasadę „rolę nadają inni administratorzy” z 2026-11-03.
- Rejestracja i logowanie (decyzja 2026-11-22, zmiana `account-registration-login`): adres e-mail i hasło, adres potwierdzany linkiem z wiadomości, reset hasła linkiem, sesja w ciasteczku HttpOnly.
- Usuwanie konta (S-07, 2027-01-02): użytkownik sam usuwa swoje konto na stronie „Twoje konto”, podając ponownie hasło. Konto, sesje i zapisane wyniki znikają od razu i nie można tego cofnąć; na adres konta wychodzi jedna wiadomość z potwierdzeniem. Ostatni admin nie może usunąć swojego konta, dopóki ktoś inny nie dostanie tej roli.
- Niepodane (patrz Open Questions): zasady prywatności porównań z innymi.

## Non-Goals

- Brak automatycznego importu wszystkich głosowań Sejmu — admin wprowadza konkretne głosowania na potrzeby pytań (zakres funkcjonalny).
- Brak publicznych profili i udostępniania indywidualnych wyników innym użytkownikom — inni widzą co najwyżej zagregowane statystyki (zgodne z NFR prywatności).
- AI nie jest wymaganiem MVP — tylko nice-to-have (FR-011) do szkicowania uzasadnień i streszczeń głosowań przez admina, z obowiązkowym zatwierdzeniem człowieka.
- Brak pełnej zgodności z WCAG-AA oraz brak wersji językowych innych niż polska (zakres niefunkcjonalny).

## Open Questions

1. **Jakie są kryteria weryfikacji stanowisk partii z deklaracji (FR-010)?** — Rozstrzygnięte 2027-01-02 (zmiana `admin-party-positions`): liczy się tylko wyraźna wypowiedź partii w danej sprawie, z linkiem do źródła; bez niej partia nie ma stanowiska. Owner: user.
2. **Jakie są kryteria doboru pytań i partii do quizu?** — Niepodane w danych wejściowych. Owner: user.
3. **Jaki jest stan testów, dokumentacji i repozytoriów demokratia.pl?** — Zamknięte 2026-11-03 jako nieistotne: projekt jest całkowicie niezależny od demokratia.pl (współdzieli tylko domenę wdrożenia). Konta z FR-001 to nowa praca, nie reuse. Owner: user.
4. **Jak użytkownik zakłada konto / loguje się i jak nadawana jest rola admina?** — Rozstrzygnięte: rejestracja i logowanie to adres e-mail i hasło z potwierdzeniem adresu i resetem hasła (2026-11-22); rolę admina, także pierwszemu adminowi, nadaje skrypt uruchamiany z GitHub Actions (2027-01-01, zob. Access Control). Owner: user.
5. **Jakie są zasady prywatności porównań z innymi (FR-007): kto i co widzi, czy wyniki są domyślnie prywatne?** — Niepodane; przy ~20 uczestnikach statystyki mają bardzo małą próbę (przy 100× tej skali zmieniłyby się tylko statystyki porównawcze, nie reguła domenowa). Owner: user.
6. **Czy wagi ważności pytań (ustalane przez admina) wpływają na FR-007 (porównanie) i na neutralność wobec partii?** — Neutralność rozstrzygnięta 2027-01-01: waga domyślnie 2, a 1 lub 3 tylko ze względu na skutki dla obywateli, nigdy ze względu na stanowiska partii (zob. Business Logic). Wpływ wag na FR-007 pozostaje otwarty. Owner: user.
7. **Jak prezentować wynik zgodności, by nie sugerować fałszywej precyzji (FR-003)?** — Z rundy Sokratesa; nierozstrzygnięte. Owner: user.
8. **Jak weryfikować zapisany wynik po zmianie stanowisk partii (FR-005 bez FR-006)?** — Rozstrzygnięte 2026-11-29 (zmiana `save-quiz-result`): zapisany wynik to migawka zgodności z partiami z chwili zapisu (procent i liczba pytań dla każdej partii oraz nazwa quizu). Nie przeliczamy go ani nie weryfikujemy po zmianie stanowisk, o czym strona zapisanego wyniku informuje; odpowiedzi nie są zapisywane. Owner: user.
9. **Jaki jest docelowy ruch (`target_scale.qps`) i wolumen danych (`target_scale.data_volume`)?** — Niepodane; znana tylko liczba użytkowników (min 5, średnio 20, max 50). Owner: user.
10. **Czy harmonogram jest realny?** — Rozstrzygnięte 2026-11-03: użytkownik uznał termin 2026-11-04 za nieosiągalny; celem MVP jest 2026-12-06. Konta są opcjonalne dla użytkownika końcowego, a observability to nice-to-have, jeśli starczy czasu. Wcześniejsze potwierdzenie z 2026-10-03 („4-week MVP requires sustained dedication; user accepted”) wydano przed ustaleniem, że konta to nowa praca. Owner: user.
11. **Czy moment użycia persony jest poprawny?** — Rozstrzygnięte 2026-11-03: użytkownik potwierdził, że „okres wyborczy, gdy musi zdecydować, na kogo głosować” jest poprawny. Owner: user.
12. **Jaki mierzalny cel ma kryterium Primary?** — Kryterium opisuje działający przepływ, bez liczbowego progu (np. liczba ukończonych quizów). Owner: user.
