---
change_id: app-logo
title: Logo „łagodna fala” w nagłówku, na karcie przeglądarki i na obrazie wyniku
status: implementing
created: 2027-01-02
updated: 2027-01-02
archived_at: null
---

## Notes

header logo from the route motif: a winding route from a start dot to a ring point, with the name next to it, and the same mark as the browser tab icon

### Zakres i decyzje (2027-01-02)

- Wybór właściciela: znak „łagodna fala” (zastąpił „krętą trasę”, która przy 16 px wyglądała jak „S”), z nazwą „Z kim mi po drodze” obok. Ten sam znak jest ikoną karty.
- Decyzje z planowania: 24 px na telefonie, hover tylko kolorem, logo także na obrazie wyniku, PNG i ICO robione raz, stara ikona w cache zaakceptowana.
- Nagłówek aplikacji (`src/app/app.html`), ikona karty (`src/index.html`, `public/`) i pobierany obraz wyniku (`src/app/ui/result-image/`).
- Wariant kontraktu: istniejący system. Źródło wartości: `src/styles.scss` (motyw „Szlak”), bez nowych tokenów i zależności.
- Odrzucone: monogram „Z” (samo „Z” kojarzy się z rosyjskim symbolem wojennym), dwa pierścienie (wyglądają jak okulary).

### Znak

Źródło: szkice z sesji `/10x-ui` z 2027-01-02, obejrzane w obu motywach i w rozmiarach od 16 do 80 px. `viewBox="0 0 32 32"`, kolejność rysowania jak niżej:

```svg
<path d="M7 26C19 26 11 8 19.5 8" fill="none" stroke="LINIA" stroke-width="4" stroke-linecap="round" />
<circle cx="24" cy="8" r="4.25" fill="none" stroke="LINIA" stroke-width="3.5" />
<circle cx="7" cy="26" r="3.5" fill="LINIA" />
```

| Miejsce       | LINIA           | Uwagi                                                      |
| ------------- | --------------- | ---------------------------------------------------------- |
| Nagłówek      | `var(--accent)` | 32 px, na telefonie 24 px, obok nazwy                      |
| Ikona (kafel) | `#ffffff`       | kafel `#0f6470`, `rx="7"`, znak bez skalowania; bez motywu |
| Obraz wyniku  | `--accent`      | 40 px, przed nazwą                                         |

Plik ikony nie widzi tokenów, więc ma kolory na stałe: to jasna wartość `--accent` i `--accent-text`.

### Kandydaci na zarzuty (do potwierdzenia w `/10x-research`)

1. Ikona karty to domyślny `favicon.ico` Angulara (`src/index.html:17`), bez wersji SVG i ikony na telefon: strony nie widać wśród kart.
2. Brak wspólnego komponentu logo; marka to sam tekst (`src/app/app.html:2`): nagłówek i karta nie mają wspólnego znaku.
3. Link marki nie ma stylu hover (`src/app/app.scss:10`): nie widać, że można go kliknąć.
4. W zakresie od planowania: marka jako tekst na pobieranym obrazie wyniku (`src/app/ui/result-image/result-image-layout.ts:108`). Osobny widok, rysowany na canvasie.
5. Odłożone: wymiary nagłówka i stopki poza skalą tokenów (`src/app/app.scss:24-25,99,106-109`). Nie dotyczą logo. Literałów kolorów w tych plikach nie ma (0).
