# Audyt ekranu wyniku

Sprawdzone 2027-01-02 w `/dev/podglad` (1280 px i kafelki 366 px) oraz w kodzie. Kolorów na sztywno w widoku: 0.

## Charges

| # | Kategoria | Dowód (przed zmianą) | Skutek dla użytkownika | Faza |
| --- | --- | --- | --- | --- |
| 1 | Brak komponentu | Komunikaty w czterech miejscach: `quiz-run.html:19`, `:101-110`, `:143-152`, `result-image.html:15-23` | Przy 8 pytaniach podpowiedź o logowaniu zaczyna się ok. 2000 px od góry na telefonie; prawdziwy quiz ma 20 pytań | 1, 2 |
| 2 | Układ | `quiz-run.scss:61-64` i `result-image.scss:3` (640 px) obok kolumn i komunikatu na 1214 px; karta partii zaczyna się na wysokości nagłówka, nie pierwszej karty pytania | Poszarpane krawędzie i pusta przestrzeń pod partiami | 2 |
| 3 | Hierarchia | `quiz-run.scss:99-108`: odpowiedź wygląda jak główny przycisk; stanowiska to ciągły tekst | Wzrok idzie do 20 takich samych pigułek, stanowiska trudno porównać | 2 |
| 4 | Przypadkowa architektura | `quiz-run.html:88-156`: pobieranie, zapis i restart pod wszystkimi pytaniami | Można nie znaleźć zapisu ani pobierania | 2 |
| 5 | Przypadkowa architektura | Brak zasady: błąd pod polami (`login.html:38`), na końcu formularza (`quiz-editor.html:303`), nad nagłówkiem (`saved-result.html:3`) | Ten sam rodzaj informacji jest na każdym ekranie gdzie indziej | 3 |

**Odłożone:** wymiary na sztywno w panelu admina, liście quizów i `app.scss`. Właściciel wybrał dla tych ekranów tylko zasadę komunikatów.
