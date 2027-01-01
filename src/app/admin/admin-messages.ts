import { HttpErrorResponse } from '@angular/common/http';

import { ApiProblem, genericMessage } from '../auth/auth-messages';
import { FieldError } from './admin.models';

/** Field limits in characters. Keep equal to LIMITS in api/quiz-rules.js. */
export const LIMITS = {
  title: 200,
  description: 2000,
  text: 500,
  sourceLabel: 255,
  sourceUrl: 500,
} as const;
export const MAX_QUESTIONS = 100;

const NOT_SAVED = 'Zmiany nie zostały zapisane, ale nadal są w formularzu.';

export const INVALID_FIELDS = 'Popraw zaznaczone pola. Nic nie zostało zapisane.';

const BY_CODE: Record<string, string> = {
  unauthenticated: `Sesja wygasła. ${NOT_SAVED} Zaloguj się w nowej karcie, wróć tutaj i zapisz ponownie.`,
  forbidden: `To konto nie ma już uprawnień administratora. ${NOT_SAVED}`,
  account_changed: `W tej przeglądarce zalogowano inne konto. ${NOT_SAVED} Zaloguj się ponownie na poprzednie konto i zapisz jeszcze raz.`,
  quiz_changed: `Ten quiz zmieniono w innym miejscu. ${NOT_SAVED} Skopiuj to, co chcesz zachować, a potem wczytaj quiz ponownie.`,
  quiz_published: `W opublikowanym quizie nie można dodawać ani usuwać pytań i partii. ${NOT_SAVED}`,
  invalid_request: `Serwer nie przyjął tych danych. ${NOT_SAVED} Skopiuj je i wczytaj stronę ponownie.`,
  payload_too_large: `Quiz jest za duży, żeby go zapisać. ${NOT_SAVED} Skróć teksty.`,
  not_found: `Tego quizu już nie ma. ${NOT_SAVED}`,
};

/** What to tell the admin when a save failed. Field errors are shown next to their fields instead. */
export function saveMessage(problem: ApiProblem): string {
  const code = problem.status === 404 ? 'not_found' : problem.code;
  return (code && BY_CODE[code]) || `${genericMessage(problem)} ${NOT_SAVED}`;
}

/** The `errors` of a 422 invalid_quiz answer; empty for anything else. */
export function readFieldErrors(error: unknown): FieldError[] {
  if (!(error instanceof HttpErrorResponse) || error.error?.code !== 'invalid_quiz') return [];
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
