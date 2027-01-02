import { FormArray, FormControl, FormGroup } from '@angular/forms';

import { Answer, Party } from '../../quiz.models';
import { LIMITS } from '../admin-messages';
import { AdminPosition, AdminQuestion, FieldError, PositionsUpdate } from '../admin.models';
import {
  date,
  field,
  revalidateControls,
  setServerError,
  text,
  toIsoDate,
  toShownDate,
  url,
} from '../form-fields';

/**
 * One party's stance on the open question. The details belong to a stance, so without one they are
 * disabled: kept in case the admin changes their mind, but neither validated nor sent.
 */
export type StanceForm = FormGroup<{
  /** null: no stance, which the database stores as no row at all. */
  stance: FormControl<Answer | null>;
  details: FormGroup<{
    justification: FormControl<string>;
    sourceLabel: FormControl<string>;
    sourceUrl: FormControl<string>;
    /** As shown, dd/mm/yyyy; the API uses ISO dates. */
    sourceDate: FormControl<string>;
  }>;
}>;

/** The parties of the quiz in the order of its party list, one form each. */
export type StancesForm = FormArray<StanceForm>;

/** positions: the stored ones of this question. */
export function stancesForm(
  question: AdminQuestion,
  parties: Party[],
  positions: AdminPosition[],
): StancesForm {
  return new FormArray(
    parties.map(({ id }) =>
      stanceForm(
        question,
        positions.find(({ partyId }) => partyId === id),
      ),
    ),
  );
}

function stanceForm(question: AdminQuestion, stored?: AdminPosition): StanceForm {
  // Most stances come from the vote the question is about, so a new one starts with its source.
  const source = stored?.source ?? question.source;
  const form: StanceForm = new FormGroup({
    stance: new FormControl<Answer | null>(stored?.stance ?? null),
    details: new FormGroup({
      justification: field(stored?.justification ?? '', text(LIMITS.justification)),
      sourceLabel: field(source.label, text(LIMITS.sourceLabel)),
      sourceUrl: field(source.url ?? '', url),
      sourceDate: field(toShownDate(source.date ?? ''), date),
    }),
  });
  const { stance, details } = form.controls;
  if (stance.value === null) details.disable();
  stance.valueChanges.subscribe((value) => {
    if (value === null) details.disable();
    else if (details.disabled) details.enable();
  });
  return form;
}

/** The forms of the parties that have a stance, in the order in which they are sent. */
const withStance = (form: StancesForm) =>
  form.controls.filter(({ controls }) => controls.stance.value !== null);

/** storedPartyIds: the parties whose stance on this question is stored now. */
export function toPositions(
  form: StancesForm,
  parties: Party[],
  storedPartyIds: ReadonlySet<number>,
): Omit<PositionsUpdate, 'version'> {
  const update: Omit<PositionsUpdate, 'version'> = { positions: [], removedPartyIds: [] };
  parties.forEach(({ id }, index) => {
    const { stance, details } = form.controls[index].getRawValue();
    if (stance !== null) {
      update.positions.push({
        partyId: id,
        stance,
        justification: details.justification.trim(),
        source: {
          label: details.sourceLabel.trim(),
          url: details.sourceUrl.trim() || null,
          date: toIsoDate(details.sourceDate),
        },
      });
    } else if (storedPartyIds.has(id)) update.removedPartyIds.push(id);
  });
  return update;
}

const DETAIL_FIELDS: Record<string, keyof StanceForm['controls']['details']['controls']> = {
  justification: 'justification',
  'source.label': 'sourceLabel',
  'source.url': 'sourceUrl',
  'source.date': 'sourceDate',
};

/**
 * Puts each server error on its control and returns the ones that belong to no single field. The index in
 * a path counts only the stances that were sent, not the parties on the page.
 */
export function applyStanceErrors(form: StancesForm, errors: FieldError[]): FieldError[] {
  const sent = withStance(form);
  return errors.filter(({ path, reason }) => {
    const match = /^positions\.(\d+)\.(.+)$/.exec(path);
    const name = match && DETAIL_FIELDS[match[2]];
    const control = name && sent[Number(match[1])]?.controls.details.controls[name];
    if (control) setServerError(control, reason);
    return !control;
  });
}

/** Runs the local validators again, which also drops the server errors of the previous save. */
export function revalidateStances(form: StancesForm): void {
  revalidateControls(
    withStance(form).flatMap(({ controls }) => Object.values(controls.details.controls)),
  );
}
