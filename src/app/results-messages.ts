import { ApiProblem, genericMessage } from './auth/auth-messages';

export const SESSION_EXPIRED = 'Sesja wygasła. Zaloguj się ponownie, aby zapisywać wyniki.';
export const LOGIN_REQUIRED = 'Zaloguj się, aby zobaczyć zapisane wyniki.';

/** What to tell the user when saving a result failed. */
export function saveMessage(problem: ApiProblem): string {
  if (problem.status === 401) return SESSION_EXPIRED;
  if (problem.code === 'consent_required') return 'Zaznacz zgodę, aby zapisać wynik.';
  return genericMessage(problem);
}
