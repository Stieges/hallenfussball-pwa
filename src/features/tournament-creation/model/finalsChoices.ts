/**
 * Angebot der Finalrunde aus den Angaben des Assistenten (Record Turniermodi, @TM-175, @TM-176). Reine Rechnung.
 */
import { effectiveFinalsChoice, type EffectiveFinalsChoice } from '../../../core/generators/finalsChoice';
import { finalsOffers, type FinalsOffer } from '../../../core/generators/finalsOffer';
import { buildFinalsTemplate } from '../../../core/generators/finalsTemplates';
import type { FinalsPreset, TiebreakerRoundKey, Tournament } from '../../../types/tournament';
import { getUniqueGroups } from '../../../utils/groupHelpers';

/** Teams je Gruppe: sind alle zugeteilt, die echten Größen; sonst die Teamzahl gleichmäßig verteilt. */
export function plannedGroupSizes(data: Partial<Tournament>): number[] {
  const all = data.teams ?? [];
  const teams = all.filter((team) => !team.isRemoved); // @TM-247: entfernte Teams spielen nicht mit
  const groups = data.numberOfGroups ?? 0;
  // die eingestellte Teamzahl kann die entfernten noch mitzählen
  const total = data.numberOfTeams === undefined || data.numberOfTeams === all.length ? teams.length : data.numberOfTeams;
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

/** Die angezeigte Finalrunde: alte Einstellungen so gelesen, wie sie gespielt werden (@TM-229, @TM-004). Nie speichern. */
export function shownFinals(data: Partial<Tournament>): EffectiveFinalsChoice | undefined {
  // mit den geplanten Größen, auch wenn die Einteilung gerade aufgelöst ist
  return data.finalsConfig && effectiveFinalsChoice(data.finalsConfig, plannedGroupSizes(data), data.matches ?? []);
}

/** Runden des Plans zu diesen Angaben (angezeigte Wahl, Vorlage des Erzeugers); `undefined`, wenn nicht erzeugbar. */
export function planFinalsRounds(data: Partial<Tournament>): TiebreakerRoundKey[] | undefined {
  const config = shownFinals(data)?.config;
  if (!config) { return undefined; }
  try {
    const plan = buildFinalsTemplate(data.numberOfGroups, plannedGroupSizes(data), config);
    if (plan.length === 0) { return undefined; }
    const isPlacement = (finalType: (typeof plan)[number]['finalType']) => finalType !== undefined && finalType !== 'final';
    const rounds: TiebreakerRoundKey[] = (['roundOf16', 'quarterfinal', 'semifinal', 'final'] as const)
      .filter((round) => plan.some((match) => match.phase === round && !isPlacement(match.finalType)));
    return plan.some((match) => isPlacement(match.finalType)) ? [...rounds, 'placement'] : rounds;
  } catch {
    return undefined;
  }
}

/** Ob der Plan zu diesen Angaben ein Viertelfinale hat (@W4-046: nur dann gibt es dafür den Haken). */
export function planHasQuarterfinals(data: Partial<Tournament>): boolean {
  return planFinalsRounds(data)?.includes('quarterfinal') ?? false;
}
