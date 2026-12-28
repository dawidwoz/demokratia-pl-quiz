// Payload types of the quiz API (api/handler.js). Keep in sync with the API.

export type Answer = 'za' | 'przeciw' | 'wstrzymuje';

export const ANSWER_LABELS: Record<Answer, string> = {
  za: 'Za',
  przeciw: 'Przeciw',
  wstrzymuje: 'Wstrzymuję się',
};

export interface QuizSummary {
  id: number;
  title: string;
  description: string | null;
  isSample: boolean;
  questionCount: number;
}

export interface QuestionSource {
  label: string;
  url: string | null;
  date: string | null;
}

export interface Question {
  id: number;
  text: string;
  source: QuestionSource;
}

export interface Party {
  id: number;
  name: string;
}

export interface Quiz {
  id: number;
  title: string;
  isSample: boolean;
  minAnswered: number;
  questions: Question[];
  parties: Party[];
}

export interface SubmittedAnswer {
  questionId: number;
  answer: Answer;
}

export interface PartyResult {
  id: number;
  name: string;
  /** Rounded whole percent, or null when the party has no stance on any answered question. */
  percent: number | null;
  /** Number of answered questions this party has a stance on. */
  counted: number;
}

/** One party's stance on one question, with the reasoning and where it comes from. */
export interface PartyPosition {
  partyId: number;
  stance: Answer;
  /** Null when the data has no justification (the sample content has none). */
  justification: string | null;
  source: QuestionSource;
}

/** Stances of the parties that have one on this question; a party without a stance is absent. */
export interface QuestionPositions {
  id: number;
  positions: PartyPosition[];
}

export interface QuizResult {
  answered: number;
  total: number;
  parties: PartyResult[];
  /** Every question of the quiz in quiz order (also the skipped ones), positions by party id. */
  questions: QuestionPositions[];
}

/**
 * A result the logged-in user saved (api/results-routes.js): a snapshot of the party scores only. No
 * answers and no per-question stances are stored, so a saved result has no "why" section.
 */
export interface SavedResult {
  id: number;
  quizId: number;
  /** The quiz title at the time of saving (the quiz may have changed or been removed since). */
  quizTitle: string;
  /** ISO 8601 timestamp of the save. */
  savedAt: string;
  answered: number;
  total: number;
  /** In result order: percent descending, "brak danych" (null) last, then by name. */
  parties: PartyResult[];
}

export interface SavedResultResponse {
  result: SavedResult;
}

export interface SavedResultsResponse {
  results: SavedResult[];
}

/** Saving one more result of a quiz deletes the oldest beyond this. Keep equal to api/results-config.js. */
export const MAX_SAVED_PER_QUIZ = 10;
