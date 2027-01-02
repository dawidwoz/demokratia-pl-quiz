import { formatDate } from '@angular/common';

import { PartyResult } from '../../quiz.models';

/** What the result screens know about a result. `parties` come in the API's order and keep it. */
export interface ResultImageInput {
  quizTitle: string;
  parties: PartyResult[];
  /** Number of questions the user answered, out of `total`. */
  answered: number;
  total: number;
  /** When the result was computed, or saved for a saved result. */
  date: Date | string;
  saved: boolean;
  isSample: boolean;
}

export interface ResultImageParty {
  name: string;
  /** The percent as text, or "brak danych". */
  value: string;
  /** Null when there is nothing to draw on the route line. */
  percent: number | null;
  basis: string;
}

/** Every text on the image, top to bottom. */
export interface ResultImageContent {
  brand: string;
  title: string;
  date: string;
  answers: string;
  sampleNote: string | null;
  parties: ResultImageParty[];
  savedNote: string | null;
  /** Invites whoever sees the image to take the quiz; the address follows the second line. */
  invitation: { question: string; call: string; address: string };
  /** Small, in the bottom right corner. */
  disclaimer: string;
}

/**
 * The texts of the result image. The image leaves the page, so it repeats what the page says around the
 * numbers. It never holds the user's answers or anything about their account. The wording of a party
 * follows party-results.html.
 */
export function resultImageContent(input: ResultImageInput): ResultImageContent {
  const date = formatDate(input.date, 'dd.MM.yyyy', 'en-US');
  return {
    brand: 'Z kim mi po drodze',
    title: input.quizTitle,
    date: input.saved ? `Wynik zapisany ${date}` : `Wynik z ${date}`,
    answers: `Twoje odpowiedzi: ${input.answered} z ${input.total} pytań`,
    sampleNote: input.isSample ? 'Quiz przykładowy: partie i ich stanowiska są zmyślone.' : null,
    parties: input.parties.map((party) => ({
      name: party.name,
      value: party.percent === null ? 'brak danych' : `${party.percent}%`,
      percent: party.percent,
      basis: basis(party, input),
    })),
    savedNote: input.saved ? 'Treść quizu mogła się zmienić od czasu zapisu.' : null,
    invitation: {
      question: 'Ciekawy swojego wyniku?',
      call: 'Sprawdź swoje poglądy już teraz',
      address: 'quiz.demokratia.pl',
    },
    disclaimer: 'To orientacyjna wskazówka, a nie rekomendacja.',
  };
}

function basis(party: PartyResult, { answered, saved }: ResultImageInput): string {
  if (party.counted > 0) return `na podstawie ${party.counted} z ${answered} pytań`;
  return `Partia ${saved ? 'nie miała' : 'nie ma'} stanowiska w żadnym z pytań, na które padła Twoja odpowiedź.`;
}
