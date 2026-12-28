import { PartyResult } from '../quiz.models';

/**
 * The parties with the highest agreement in a saved result, for the list view. Every party tied at
 * the top is returned, in the stored result order, so a tie never favours one party (PRD neutrality
 * guardrail). `percent` is null, with no names, when no party has a percent ("brak danych").
 */
export function topParties(parties: PartyResult[]): { names: string[]; percent: number | null } {
  const percents = parties
    .map((party) => party.percent)
    .filter((percent): percent is number => percent !== null);
  if (percents.length === 0) return { names: [], percent: null };
  const top = Math.max(...percents);
  return {
    names: parties.filter((party) => party.percent === top).map((party) => party.name),
    percent: top,
  };
}
