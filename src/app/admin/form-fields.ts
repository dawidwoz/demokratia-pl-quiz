import { AbstractControl, FormControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { LIMITS, fieldMessage } from './admin-messages';

// What the forms of the admin panel share. Every control reports at most one error, `{ reason }`, with the
// reason codes of the API, so a local and a server error look the same.

// Characters as the database counts them, not UTF-16 units.
const length = (value: string) => Array.from(value).length;

/** As isHttpUrl in api/quiz-rules.js: new URL() alone also accepts "https:sejm.gov.pl". */
function isHttpUrl(value: string): boolean {
  try {
    new URL(value);
    return /^https?:\/\//i.test(value);
  } catch {
    return false;
  }
}

export function text(max: number, required = true): ValidatorFn {
  return ({ value }: AbstractControl<string>): ValidationErrors | null => {
    const trimmed = value.trim();
    if (trimmed === '') return required ? { reason: 'required' } : null;
    return length(trimmed) > max ? { reason: 'too_long' } : null;
  };
}

export const url: ValidatorFn = (control) => {
  const value = (control.value as string).trim();
  if (value !== '' && !isHttpUrl(value)) return { reason: 'invalid_url' };
  return text(LIMITS.sourceUrl, false)(control);
};

/** "2026-01-31" -> "31/01/2026". */
export const toShownDate = (iso: string) => iso.split('-').reverse().join('/');

/** "31/01/2026" (also with dots, dashes or single digits) -> "2026-01-31"; null if there is no such day. */
export function toIsoDate(shown: string): string | null {
  const match = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(shown.trim());
  if (!match) return null;
  const iso = `${match[4]}-${match[3].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // A day such as 31/02 is either refused or moved to the next month.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

export const date: ValidatorFn = ({ value }) => {
  if (value.trim() === '') return { reason: 'required' };
  return toIsoDate(value) ? null : { reason: 'invalid_date' };
};

export const field = (value: string, validator: ValidatorFn) =>
  new FormControl(value, { nonNullable: true, validators: validator });

/**
 * Validators that repeat what the server said about a value, until the value changes. A plain setErrors()
 * would not do: Angular validates a control again when it is shown again, which would drop the error.
 */
const serverValidators = new WeakMap<AbstractControl, ValidatorFn>();

export function setServerError(control: AbstractControl, reason: string): void {
  const rejected: unknown = control.value;
  const validator: ValidatorFn = ({ value }) => (value === rejected ? { reason } : null);
  serverValidators.set(control, validator);
  control.addValidators(validator);
  control.updateValueAndValidity();
  control.markAsTouched();
}

/** Runs the local validators again, which also drops the server errors of the previous save. */
export function revalidateControls(controls: AbstractControl[]): void {
  for (const control of controls) {
    const validator = serverValidators.get(control);
    if (validator) control.removeValidators(validator);
    control.updateValueAndValidity();
  }
}

/** The message for a field, or '' while it is fine or has not been visited yet. */
export function errorOf(control: AbstractControl, max?: number): string {
  const reason: unknown = control.touched ? control.errors?.['reason'] : undefined;
  return typeof reason === 'string' ? fieldMessage(reason, max) : '';
}
