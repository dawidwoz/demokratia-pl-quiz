---
change_id: result-screen-readability
title: Czytelny ekran wyniku i jedno miejsce na komunikaty
status: archived
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02T14:48:33Z
---

## Notes

make the quiz result screen easier to read: one alignment grid, all banners in one place at the top, and the same banner rule in the other views

### Zakres i decyzje (2027-01-02)

- Wybór właściciela: przebudowa ekranu wyniku, a na pozostałych ekranach tylko zasada komunikatów.
- Wariant kontraktu: istniejący system. Źródło wartości: `src/styles.scss` (motyw „Szlak”), bez nowych kolorów i zależności.
- Zasada: każdy `.notice` stoi w `<app-banners>` zaraz pod nagłówkiem strony. Komunikat o jednym polu zostaje przy polu (`.field-error`, `.hint`). Na ekranie pytania komunikaty są nad postępem, bo nagłówkiem jest tam samo pytanie.
- Wyjątek: pytanie „Wycofać ten quiz?” w panelu publikacji zostaje przy przyciskach, bo to potwierdzenie, a nie komunikat.
- Odpowiedź użytkownika przy pytaniu zostaje wyraźna (prośba właściciela z `quiz-szlak-theme`), ale nie wygląda już jak przycisk.
