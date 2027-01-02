const ANSWER = '[data-answer="za"]';
const SKIP = '[data-action="skip"]';
const BACK = '[data-action="back"]';
const SUBMIT = '[data-action="submit"]';
const CONSENT = '[data-testid="save-consent"]';
const SAVE = '[data-action="save"]';
const EXPORT = '[data-action="export-image"]';

/** What a faked request does: answers, never finishes, or fails with this HTTP status. */
export type Reply = 'ok' | 'pending' | 404 | 503;

/** One tile of the preview: how the faked API behaves and what is clicked to reach the state. */
export interface Scenario {
  title: string;
  load?: Reply | 'no-questions';
  submit?: Reply;
  save?: Reply;
  /** Makes the image export never finish, fail, or end without a file; otherwise it works for real. */
  image?: 'pending' | 'fail' | 'done';
  sample?: boolean;
  signedIn?: boolean;
  /** How many results of this quiz the signed-in user has saved already. */
  savedBefore?: number;
  /** Selectors clicked in order, each once it is on the page and enabled. */
  clicks?: string[];
  /** Takes the full width of the preview instead of one column. */
  wide?: boolean;
}

const times = (count: number, selector: string) => Array.from({ length: count }, () => selector);
const answerAll = times(8, ANSWER);
const toResult = [...answerAll, SUBMIT];

export const SCENARIOS: Scenario[] = [
  { title: 'Pytanie pierwsze' },
  { title: 'Pytanie quizu przykładowego', sample: true },
  { title: 'Zaznaczona odpowiedź, długie pytanie', clicks: [ANSWER, ANSWER, BACK] },
  { title: 'Ostatnie pytanie, wynik zablokowany', clicks: times(7, SKIP) },
  { title: 'Ostatnie pytanie, wynik dostępny', clicks: answerAll },
  { title: 'Wysyłanie odpowiedzi', submit: 'pending', clicks: toResult },
  { title: 'Błąd obliczania wyniku', submit: 503, clicks: toResult },
  { title: 'Ładowanie quizu', load: 'pending' },
  { title: 'Błąd wczytania quizu', load: 503 },
  { title: 'Quiz nie istnieje', load: 404 },
  { title: 'Quiz bez pytań', load: 'no-questions' },
  { title: 'Wynik bez logowania', clicks: [...toResult, 'summary'], wide: true },
  { title: 'Wynik quizu przykładowego', sample: true, clicks: toResult },
  { title: 'Wynik po zalogowaniu, bez zgody', signedIn: true, clicks: toResult },
  {
    title: 'Zgoda zaznaczona, limit zapisów',
    signedIn: true,
    savedBefore: 10,
    clicks: [...toResult, CONSENT],
  },
  {
    title: 'Zapisywanie wyniku',
    signedIn: true,
    save: 'pending',
    clicks: [...toResult, CONSENT, SAVE],
  },
  { title: 'Wynik zapisany', signedIn: true, clicks: [...toResult, CONSENT, SAVE] },
  {
    title: 'Błąd zapisu wyniku',
    signedIn: true,
    save: 503,
    clicks: [...toResult, CONSENT, SAVE],
  },
  { title: 'Tworzenie obrazu', image: 'pending', clicks: [...toResult, EXPORT] },
  { title: 'Obraz gotowy', image: 'done', clicks: [...toResult, EXPORT] },
  { title: 'Błąd tworzenia obrazu', image: 'fail', clicks: [...toResult, EXPORT] },
];
