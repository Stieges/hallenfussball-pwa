/**
 * Angebot der Finalrunde aus den Angaben des Assistenten (Record Turniermodi, @TM-175, @TM-176). Reine Rechnung.
 */
import { finalsOffers, type FinalsOffer } from '../../../core/generators/finalsOffer';
import type { FinalsPreset, Tournament } from '../../../types/tournament';
import { getUniqueGroups } from '../../../utils/groupHelpers';

/** Teams je Gruppe: sind alle zugeteilt, die echten Größen; sonst die Teamzahl gleichmäßig verteilt. */
export function plannedGroupSizes(data: Partial<Tournament>): number[] {
  const teams = data.teams ?? [];
  const groups = data.numberOfGroups ?? 0;
  const total = data.numberOfTeams ?? teams.length;
  if (teams.length > 0 && teams.length === total && teams.every((team) => Boolean(team.group))) {
    return getUniqueGroups(teams).map((group) => teams.filter((team) => team.group === group).length);
  }
  return Array.from({ length: groups }, (_, index) => Math.floor(total / groups) + (index < total % groups ? 1 : 0));
}

/**
 * Die Wahlen für diese Angaben. Bei 2 Gruppen bleibt eine gespeicherte Wahl wählbar, die der Generator trotz
 * „jede Gruppe lässt ein Team zurück“ noch erzeugt (bis 4 Teams, Bestand).
 */
export function finalsChoices(data: Partial<Tournament>): { offers: FinalsOffer[]; defaultPreset: FinalsPreset } {
  const sizes = plannedGroupSizes(data);
  const { offers, defaultPreset } = finalsOffers(sizes);
  const stored = data.finalsConfig?.preset === 'all-places' ? 'top-4' : data.finalsConfig?.preset;
  return {
    offers: offers.map((offer) => {
      const stillPlayable = sizes.length === 2 && offer.preset === stored && offer.reason === 'noGroupEliminates'
        && offer.teams <= 4 && Math.min(...sizes) >= offer.teams / 2;
      if (!stillPlayable) { return offer; }
      const { reason: _reason, ...available } = offer;
      return available;
    }),
    defaultPreset,
  };
}
