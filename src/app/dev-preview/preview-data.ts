import { Answer, Quiz, QuizResult, SavedResult } from '../quiz.models';

// Made-up content for the state preview. No real party, vote or person appears here on purpose.

const QUESTIONS = [
  'Czy przykładowa ustawa o parkach miejskich powinna zostać uchwalona?',
  'Czy przykładowa ustawa o zmianie ustawy o bibliotekach publicznych oraz niektórych innych ustaw (finansowanie zakupu nowości wydawniczych) powinna zostać uchwalona?',
  'Czy należy przyjąć przykładowy projekt?',
  'Czy przykładowa ustawa o ścieżkach rowerowych powinna zostać uchwalona?',
  'Czy przykładowa ustawa o oświetleniu ulic powinna zostać uchwalona?',
  'Czy przykładowa ustawa o placach zabaw powinna zostać uchwalona?',
  'Czy przykładowa ustawa o fontannach powinna zostać uchwalona?',
  'Czy przykładowa ustawa o ławkach powinna zostać uchwalona?',
];

const PARTIES = [
  'Partia A',
  'Partia B',
  'Partia C',
  'Partia o bardzo długiej przykładowej nazwie',
  'Partia E',
];

const STANCES: Answer[] = ['za', 'przeciw', 'wstrzymuje'];

export const PREVIEW_QUIZ: Quiz = {
  id: 1,
  title: 'Quiz do podglądu',
  isSample: false,
  minAnswered: 4,
  questions: QUESTIONS.map((text, index) => ({
    id: index + 1,
    text,
    source: {
      label: `Przykładowe posiedzenie, głosowanie nr ${index + 1}`,
      url: index === 2 ? null : 'https://example.org/',
      date: '2026-01-15',
    },
  })),
  parties: PARTIES.map((name, index) => ({ id: index + 1, name })),
};

/** Covers a full score, a tie, zero and a party without data. */
const PARTY_RESULTS = [
  { id: 1, name: PARTIES[0], percent: 100, counted: 8 },
  { id: 2, name: PARTIES[1], percent: 63, counted: 8 },
  { id: 4, name: PARTIES[3], percent: 63, counted: 5 },
  { id: 3, name: PARTIES[2], percent: 0, counted: 8 },
  { id: 5, name: PARTIES[4], percent: null, counted: 0 },
];

export const PREVIEW_RESULT: QuizResult = {
  answered: 8,
  total: 8,
  parties: PARTY_RESULTS,
  questions: PREVIEW_QUIZ.questions.map((question, index) => ({
    id: question.id,
    // The last party has no stance on anything.
    positions: PREVIEW_QUIZ.parties.slice(0, -1).map((party, offset) => ({
      partyId: party.id,
      stance: STANCES[(index + offset) % STANCES.length],
      justification:
        offset === 1 ? null : `Przykładowe uzasadnienie stanowiska: ${party.name} w tym pytaniu.`,
      source: {
        label: `Przykładowe wyniki imienne nr ${question.id}`,
        url: offset === 2 ? null : 'https://example.org/',
        date: '2026-01-15',
      },
    })),
  })),
};

export const PREVIEW_SAVED: SavedResult = {
  id: 1,
  quizId: PREVIEW_QUIZ.id,
  quizTitle: PREVIEW_QUIZ.title,
  savedAt: '2026-01-15T12:00:00.000Z',
  answered: PREVIEW_RESULT.answered,
  total: PREVIEW_RESULT.total,
  parties: PARTY_RESULTS,
};
