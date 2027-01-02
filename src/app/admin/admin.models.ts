// Payload types of the admin API (api/admin-routes.js). Keep in sync with the API.

import { Party, PartyPosition, QuestionSource } from '../quiz.models';

export interface AdminQuizSummary {
  id: number;
  title: string;
  published: boolean;
  questionCount: number;
  partyCount: number;
  /** ISO 8601 timestamp of the last change. */
  updatedAt: string;
}

/** A question as it is sent: `id` is null for one that does not exist on the server yet. */
export interface QuestionInput {
  id: number | null;
  text: string;
  weight: number;
  source: QuestionSource;
}

export interface AdminQuestion extends QuestionInput {
  id: number;
  /** Party stances stored for this question; deleting the question deletes them. */
  stanceCount: number;
}

export interface PublishProblem {
  code:
    'too_few_questions' | 'too_few_parties' | 'question_without_stance' | 'party_without_stance';
  questionId?: number;
  partyId?: number;
}

export interface AdminQuiz {
  id: number;
  title: string;
  description: string;
  published: boolean;
  /** Sent back with a save; an older one is refused, so nobody overwrites someone else's changes. */
  version: number;
  updatedAt: string;
  partyIds: number[];
  questions: AdminQuestion[];
  problems: PublishProblem[];
}

export interface QuizInput {
  title: string;
  description: string | null;
  partyIds: number[];
  /** In quiz order. */
  questions: QuestionInput[];
}

export interface QuizUpdate extends QuizInput {
  version: number;
  /** Every stored question must be either in `questions` or named here. */
  removedQuestionIds: number[];
}

/** A party's stance on one question. Without a stance there is no entry. */
export interface AdminPosition extends PartyPosition {
  questionId: number;
}

/** All stances of one question, as they are sent. */
export interface PositionsUpdate {
  version: number;
  positions: PartyPosition[];
  /** Every stored stance of the question must be either in `positions` or named here by its party. */
  removedPartyIds: number[];
}

/** One value the admin has to correct, e.g. `{ path: 'questions.3.source.url', reason: 'too_long' }`. */
export interface FieldError {
  path: string;
  reason: string;
}

export interface AdminQuizListResponse {
  quizzes: AdminQuizSummary[];
}

export interface AdminPartiesResponse {
  parties: Party[];
}

export interface AdminPartyResponse {
  party: Party;
}

export interface AdminQuizResponse {
  quiz: AdminQuiz;
}

export interface AdminPositionsResponse {
  quiz: AdminQuiz;
  /** The parties of the quiz, by id. */
  parties: Party[];
  positions: AdminPosition[];
}
