/**
 * Angebot der Finalrunde: welche Feldgrößen die Turnierleitung wählen kann, sonst mit Grund (Record Turniermodi,
 * „Welche Finalrunden angeboten werden“, Bedingungen a–e). Reine Rechnung; bei ungleich großen Gruppen zählt die
 * kleinste. `preset` bleibt die gespeicherte Einstellung und wird als Feldgröße gelesen.
 */
import type { FinalsPreset } from '../../types/tournament';
import { FINALS_ALLOCATION_ENABLED, FINALS_ROUND_OF_16_ENABLED } from './finalsSwitches';
import { seedingShape, type FinalsField } from './knockoutSeeding';

export { FINALS_ALLOCATION_ENABLED };

export type OfferReason =
  | 'winnerMissing' | 'tooManyPerGroup' | 'fillerGroupsTooSmall' | 'moreThanTeams'
  | 'noGroupEliminates' | 'tooManyGroups' | 'notYetAvailable';

export interface FinalsOffer {
  preset: 'final-only' | 'top-4' | 'top-8' | 'top-16';
  teams: FinalsField;
  koMatches: number;
  reason?: OfferReason;
}

/** Bis zu so vielen Gruppen gilt die Setzregel. */
const MAX_GROUPS = 15;

const FIELDS: ReadonlyArray<{ preset: FinalsOffer['preset']; teams: FinalsField }> = [
  { preset: 'final-only', teams: 2 },
  { preset: 'top-4', teams: 4 },
  { preset: 'top-8', teams: 8 },
  { preset: 'top-16', teams: 16 },
];

function reasonFor(groupSizes: readonly number[], field: FinalsField): OfferReason | undefined {
  const groups = groupSizes.length;
  const total = groupSizes.reduce((sum, size) => sum + size, 0);
  const smallest = Math.min(...groupSizes);
  if (groups > MAX_GROUPS) { return 'tooManyGroups'; }
  if (groups > field) { return 'winnerMissing'; }
  const { direct, fillers } = seedingShape(groups, field);
  // (b) höchstens die ersten zwei; Ausnahmen: 1 Gruppe und 2 Gruppen mit 8 Teams (die ersten vier)
  if (direct > 2 && groups > 1 && !(groups === 2 && field === 8)) { return 'tooManyPerGroup'; }
  if (field > total) { return 'moreThanTeams'; }
  if (fillers > 0 && smallest < direct + 2) { return 'fillerGroupsTooSmall'; }
  // (e) nur ohne Auffüller und erst ab 2 Gruppen: jede Gruppe lässt mindestens ein Team zurück
  if (fillers === 0 && groups > 1 && smallest < direct + 1) { return 'noGroupEliminates'; }
  if (fillers > 0 && !FINALS_ALLOCATION_ENABLED) { return 'notYetAvailable'; }
  if (field === 16 && !FINALS_ROUND_OF_16_ENABLED) { return 'notYetAvailable'; }
  return undefined;
}

/** Voreinstellung: das kleinste Feld ab 4 Teams mit jedem Gruppensieger, sofern angeboten, sonst keine. */
function defaultPresetOf(groups: number, offers: readonly FinalsOffer[]): FinalsPreset {
  const smallest = offers.find((offer) => offer.teams >= 4 && offer.teams >= groups);
  return smallest !== undefined && smallest.reason === undefined ? smallest.preset : 'none';
}

/**
 * Alle Wahlen für diese Gruppen, angeboten ist eine ohne `reason`. `koMatches` = Teams − 1, mit Spiel um Platz 3
 * (`thirdPlace`, nur mit Halbfinale) eines mehr. Bei 1 Gruppe gibt es nur das Halbfinale (@TM-142).
 */
export function finalsOffers(
  groupSizes: readonly number[],
  { thirdPlace = false }: { thirdPlace?: boolean } = {},
): { offers: FinalsOffer[]; defaultPreset: FinalsPreset } {
  if (groupSizes.length === 0) {
    return { offers: [], defaultPreset: 'none' };
  }
  const fields = groupSizes.length === 1 ? FIELDS.filter((f) => f.teams === 4) : FIELDS;
  const offers = fields.map(({ preset, teams }): FinalsOffer => {
    const reason = reasonFor(groupSizes, teams);
    const koMatches = teams - 1 + (thirdPlace && teams >= 4 ? 1 : 0);
    return { preset, teams, koMatches, ...(reason === undefined ? {} : { reason }) };
  });
  return { offers, defaultPreset: defaultPresetOf(groupSizes.length, offers) };
}
