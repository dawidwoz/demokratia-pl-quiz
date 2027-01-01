import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';

import { Party } from '../../quiz.models';
import { LIMITS } from '../admin-messages';
import { AdminQuestion, AdminQuiz, FieldError, QuizInput } from '../admin.models';

/**
 * The editor's form and its conversion to and from the API types. Every control reports at most one
 * error, `{ reason }`, with the reason codes of the API, so a local and a server error look the same.
 */
export type QuestionForm = FormGroup<{
  id: FormControl<number | null>;
  text: FormControl<string>;
  weight: FormControl<number>;
  sourceLabel: FormControl<string>;
  sourceUrl: FormControl<string>;
  /** As shown, dd/mm/yyyy; the API uses ISO dates. */
  sourceDate: FormControl<string>;
}>;

export type QuizForm = FormGroup<{
  title: FormControl<string>;
  description: FormControl<string>;
  /** One checkbox per existing party, in the order of the party list. */
  parties: FormArray<FormControl<boolean>>;
  questions: FormArray<QuestionForm>;
}>;

const DEFAULT_WEIGHT = 2;

// Characters as the database counts them, not UTF-16 units.
const length = (value: string) => Array.from(value).length;

function isHttpUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function text(max: number, required = true): ValidatorFn {
  return ({ value }: AbstractControl<string>): ValidationErrors | null => {
    const trimmed = value.trim();
    if (trimmed === '') return required ? { reason: 'required' } : null;
    return length(trimmed) > max ? { reason: 'too_long' } : null;
  };
}

const url: ValidatorFn = (control) => {
  const value = (control.value as string).trim();
  if (value !== '' && !isHttpUrl(value)) return { reason: 'invalid_url' };
  return text(LIMITS.sourceUrl, false)(control);
};

/** "2026-01-31" -> "31/01/2026". */
const toShownDate = (iso: string) => iso.split('-').reverse().join('/');

/** "31/01/2026" (also with dots, dashes or single digits) -> "2026-01-31"; null if there is no such day. */
function toIsoDate(shown: string): string | null {
  const match = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(shown.trim());
  if (!match) return null;
  const iso = `${match[4]}-${match[3].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // A day such as 31/02 is either refused or moved to the next month.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

const date: ValidatorFn = ({ value }) => {
  if (value.trim() === '') return { reason: 'required' };
  return toIsoDate(value) ? null : { reason: 'invalid_date' };
};

const field = (value: string, validator: ValidatorFn) =>
  new FormControl(value, { nonNullable: true, validators: validator });

export function questionForm(question?: AdminQuestion): QuestionForm {
  return new FormGroup({
    id: new FormControl<number | null>(question?.id ?? null),
    text: field(question?.text ?? '', text(LIMITS.text)),
    weight: new FormControl(question?.weight ?? DEFAULT_WEIGHT, { nonNullable: true }),
    sourceLabel: field(question?.source.label ?? '', text(LIMITS.sourceLabel)),
    sourceUrl: field(question?.source.url ?? '', url),
    sourceDate: field(toShownDate(question?.source.date ?? ''), date),
  });
}

/** quiz: null for a new one. */
export function quizForm(quiz: AdminQuiz | null, parties: Party[]): QuizForm {
  const form: QuizForm = new FormGroup({
    title: field(quiz?.title ?? '', text(LIMITS.title)),
    description: field(quiz?.description ?? '', text(LIMITS.description, false)),
    parties: new FormArray(
      parties.map(
        ({ id }) => new FormControl(quiz?.partyIds.includes(id) ?? false, { nonNullable: true }),
      ),
    ),
    questions: new FormArray((quiz?.questions ?? []).map((question) => questionForm(question))),
  });
  if (quiz?.published) form.controls.parties.disable();
  return form;
}

export function toQuizInput(form: QuizForm, parties: Party[]): QuizInput {
  const value = form.getRawValue(); // includes the disabled party checkboxes
  return {
    title: value.title.trim(),
    description: value.description.trim() || null,
    partyIds: parties.filter((_, index) => value.parties[index]).map((party) => party.id),
    questions: value.questions.map((question) => ({
      id: question.id,
      text: question.text.trim(),
      weight: question.weight,
      source: {
        label: question.sourceLabel.trim(),
        url: question.sourceUrl.trim() || null,
        date: toIsoDate(question.sourceDate),
      },
    })),
  };
}

const QUESTION_FIELDS: Record<string, keyof QuestionForm['controls']> = {
  text: 'text',
  weight: 'weight',
  'source.label': 'sourceLabel',
  'source.url': 'sourceUrl',
  'source.date': 'sourceDate',
};

/**
 * Validators that repeat what the server said about a value, until the value changes. A plain setErrors()
 * would not do: Angular validates a control again when its card is opened, which would drop the error.
 */
const serverValidators = new WeakMap<AbstractControl, ValidatorFn>();

function setServerError(control: AbstractControl, reason: string): void {
  const rejected: unknown = control.value;
  const validator: ValidatorFn = ({ value }) => (value === rejected ? { reason } : null);
  serverValidators.set(control, validator);
  control.addValidators(validator);
  control.updateValueAndValidity();
  control.markAsTouched();
}

/** Puts each server error on its control and returns the ones that belong to no single field. */
export function applyFieldErrors(form: QuizForm, errors: FieldError[]): FieldError[] {
  return errors.filter(({ path, reason }) => {
    const control = controlAt(form, path);
    if (control) setServerError(control, reason);
    return !control;
  });
}

function controlAt(form: QuizForm, path: string): AbstractControl | undefined {
  if (path === 'title' || path === 'description') return form.controls[path];
  const match = /^questions\.(\d+)\.(.+)$/.exec(path);
  const name = match && QUESTION_FIELDS[match[2]];
  return name ? form.controls.questions.controls[Number(match[1])]?.controls[name] : undefined;
}

/** Runs the local validators again, which also drops the server errors of the previous save. */
export function revalidate(form: QuizForm): void {
  const { title, description, questions } = form.controls;
  const controls = [
    title,
    description,
    ...questions.controls.flatMap((q) => Object.values(q.controls)),
  ];
  for (const control of controls) {
    const validator = serverValidators.get(control);
    if (validator) control.removeValidators(validator);
    control.updateValueAndValidity();
  }
}
