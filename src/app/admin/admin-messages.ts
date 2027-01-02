import { HttpErrorResponse } from '@angular/common/http';

import { ApiProblem, genericMessage } from '../auth/auth-messages';
import { Party } from '../quiz.models';
import { AdminQuiz, FieldError, PublishProblem } from './admin.models';

/** Field limits in characters. Keep equal to LIMITS in api/quiz-rules.js. */
export const LIMITS = {
  title: 200,
  description: 2000,
  text: 500,
  sourceLabel: 255,
  sourceUrl: 500,
  justification: 1000,
  partyName: 120,
} as const;
export const MAX_QUESTIONS = 100;
/** What a published quiz needs at least; also from api/quiz-rules.js. */
const MIN_QUESTIONS = 8;
const MIN_PARTIES = 2;

const NOT_SAVED = 'Zmiany nie zostały zapisane, ale nadal są w formularzu.';

export const INVALID_FIELDS = 'Popraw zaznaczone pola. Nic nie zostało zapisane.';

const BY_CODE: Record<string, string> = {
  unauthenticated: `Sesja wygasła. ${NOT_SAVED} Zaloguj się w nowej karcie, wróć tutaj i zapisz ponownie.`,
  forbidden: `To konto nie ma już uprawnień administratora. ${NOT_SAVED}`,
  account_changed: `W tej przeglądarce zalogowano inne konto. ${NOT_SAVED} Zaloguj się ponownie na poprzednie konto i zapisz jeszcze raz.`,
  quiz_changed: `Ten quiz zmieniono w innym miejscu. ${NOT_SAVED} Skopiuj to, co chcesz zachować, a potem wczytaj quiz ponownie.`,
  quiz_published: `W opublikowanym quizie nie można dodawać ani usuwać pytań i partii. ${NOT_SAVED}`,
  last_stance: `W opublikowanym quizie każde pytanie i każda partia muszą mieć co najmniej jedno stanowisko. ${NOT_SAVED}`,
  invalid_request: `Serwer nie przyjął tych danych. ${NOT_SAVED} Skopiuj je i wczytaj stronę ponownie.`,
  payload_too_large: `Quiz jest za duży, żeby go zapisać. ${NOT_SAVED} Skróć teksty.`,
  not_found: `Tego quizu już nie ma. ${NOT_SAVED}`,
};

/** No answer, or a server error: the save may have gone through all the same. */
export const isUncertain = ({ status }: ApiProblem) => status === 0 || status >= 500;

const uncertainCause = ({ status }: ApiProblem) =>
  status === 0 ? 'Nie można połączyć się z serwerem.' : 'Serwer nie potwierdził zapisu.';

/**
 * What to tell the admin when a save failed. Field errors are shown next to their fields instead.
 * isNew: the quiz was being created, so saving again could create it twice.
 */
export function saveMessage(problem: ApiProblem, isNew = false): string {
  if (isUncertain(problem)) {
    const advice = isNew
      ? 'Zanim zapiszesz ponownie, sprawdź na liście quizów, czy wersja robocza już nie powstała.'
      : 'Spróbuj zapisać ponownie. Jeśli zobaczysz wtedy, że quiz zmieniono w innym miejscu, poprzedni zapis mógł się udać.';
    return `${uncertainCause(problem)} Nie wiadomo, czy zmiany zostały zapisane, ale nadal są w formularzu. ${advice}`;
  }
  const code = problem.status === 404 ? 'not_found' : problem.code;
  return (code && BY_CODE[code]) || `${genericMessage(problem)} ${NOT_SAVED}`;
}

/** As saveMessage, for adding (isNew) or renaming a party. */
export function partyMessage(problem: ApiProblem, isNew: boolean): string {
  if (isUncertain(problem)) {
    const advice = isNew
      ? 'Spróbuj ponownie. Jeśli zobaczysz wtedy, że taka partia już istnieje, poprzedni zapis mógł się udać.'
      : 'Spróbuj zapisać ponownie.';
    return `${uncertainCause(problem)} Nie wiadomo, czy nazwa została zapisana, ale nadal jest w formularzu. ${advice}`;
  }
  if (problem.status === 404) return `Tej partii już nie ma. ${NOT_SAVED}`;
  return saveMessage(problem);
}

const PUBLISH_BY_CODE: Record<string, string> = {
  unauthenticated: 'Sesja wygasła. Zaloguj się w nowej karcie, wróć tutaj i spróbuj ponownie.',
  forbidden: 'To konto nie ma już uprawnień administratora.',
  account_changed:
    'W tej przeglądarce zalogowano inne konto. Zaloguj się ponownie na poprzednie konto i spróbuj jeszcze raz.',
  quiz_changed:
    'Ten quiz zmieniono w innym miejscu. Wczytaj stronę ponownie i sprawdź go, zanim spróbujesz jeszcze raz.',
  not_publishable: 'Quizu nie można opublikować, dopóki nie zostanie uzupełniony.',
  not_found: 'Tego quizu już nie ma.',
};

/** What to tell the admin when publishing or unpublishing failed. */
export function publishMessage(problem: ApiProblem): string {
  const code = problem.status === 404 ? 'not_found' : problem.code;
  return (code && PUBLISH_BY_CODE[code]) || genericMessage(problem);
}

/** The `problems` of a 422 not_publishable or last_stance answer; empty for anything else. */
export function readPublishProblems(error: unknown): PublishProblem[] {
  if (!(error instanceof HttpErrorResponse)) return [];
  if (!['not_publishable', 'last_stance'].includes(error.error?.code)) return [];
  const problems: unknown = error.error.problems;
  return Array.isArray(problems) ? (problems as PublishProblem[]) : [];
}

/** One reason why the stored quiz cannot be published, naming the question or the party. */
export function problemMessage(
  problem: PublishProblem,
  quiz: Pick<AdminQuiz, 'questions' | 'partyIds'>,
  parties: Party[],
): string {
  switch (problem.code) {
    case 'too_few_questions':
      return `Za mało pytań: ${quiz.questions.length}, potrzeba co najmniej ${MIN_QUESTIONS}.`;
    case 'too_few_parties':
      return `Za mało partii: ${quiz.partyIds.length}, potrzeba co najmniej ${MIN_PARTIES}.`;
    case 'question_without_stance': {
      const index = quiz.questions.findIndex(({ id }) => id === problem.questionId);
      if (index < 0) return 'Jedno z pytań nie ma stanowiska żadnej partii.';
      return `Pytanie ${index + 1} („${quiz.questions[index].text}”) nie ma stanowiska żadnej partii z quizu.`;
    }
    case 'party_without_stance': {
      const party = parties.find(({ id }) => id === problem.partyId);
      return party
        ? `Partia ${party.name} nie ma stanowiska w żadnym pytaniu.`
        : 'Jedna z partii nie ma stanowiska w żadnym pytaniu.';
    }
    default:
      return 'Quiz nie spełnia warunków publikacji.';
  }
}

/** The `errors` of a 422 invalid_quiz or invalid_party answer; empty for anything else. */
export function readFieldErrors(error: unknown): FieldError[] {
  if (!(error instanceof HttpErrorResponse)) return [];
  if (!['invalid_quiz', 'invalid_party'].includes(error.error?.code)) return [];
  const errors: unknown = error.error.errors;
  return Array.isArray(errors) ? (errors as FieldError[]) : [];
}

/** Message for one field, from the reason code shared by the form validators and the API. */
export function fieldMessage(reason: string, max?: number): string {
  switch (reason) {
    case 'required':
      return 'Wypełnij to pole.';
    case 'too_long':
      return max ? `Tekst jest za długi (najwyżej ${max} znaków).` : 'Tekst jest za długi.';
    case 'duplicate':
      return 'Partia o takiej nazwie już istnieje.';
    case 'invalid_url':
      return 'Podaj pełny adres zaczynający się od https:// albo http://.';
    case 'invalid_date':
      return 'Podaj istniejącą datę w formacie dd/mm/rrrr, np. 31/01/2026.';
    case 'future_date':
      return 'Data źródła nie może być z przyszłości.';
    case 'invalid_weight':
      return 'Wybierz wagę 1, 2 albo 3.';
    default:
      return 'Popraw to pole.';
  }
}
