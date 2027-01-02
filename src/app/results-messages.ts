import { ApiProblem, genericMessage } from './auth/auth-messages';

export const SESSION_EXPIRED = 'Sesja wygasła. Zaloguj się ponownie, aby zapisywać wyniki.';
export const LOGIN_REQUIRED = 'Zaloguj się, aby zobaczyć zapisane wyniki.';

export const ACCOUNT_CHANGED =
  'W tej przeglądarce zalogowano inne konto. Sprawdź adres e-mail u góry strony, zanim zapiszesz wynik.';
export const NOT_DELETED =
  'Wynik nie został usunięty: w tej przeglądarce zalogowano inne konto. Zaloguj się na konto, na którym jest zapisany, i usuń go ponownie.';
export const CONSENT_OUTDATED =
  'Polityka Prywatności zmieniła się od czasu otwarcia tej strony. Aby zapisać wynik, odśwież stronę i rozwiąż quiz ponownie.';

export const IMAGE_READY = 'Obraz gotowy. Szukaj go w pobranych plikach.';
export const IMAGE_FAILED = 'Nie udało się utworzyć obrazu. Spróbuj ponownie.';

/** What to tell the user when saving a result failed. */
export function saveMessage(problem: ApiProblem): string {
  if (problem.status === 401) return SESSION_EXPIRED;
  if (problem.code === 'consent_required') return 'Zaznacz zgodę, aby zapisać wynik.';
  if (problem.code === 'account_changed') return ACCOUNT_CHANGED;
  if (problem.code === 'consent_outdated') return CONSENT_OUTDATED;
  return genericMessage(problem);
}
