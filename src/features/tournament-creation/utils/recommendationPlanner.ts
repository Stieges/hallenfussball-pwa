/**
 * Der Planer für die Zeit-Empfehlung (@W4-020, @W4-054): plant je Team- und Felderzahl das Formular so, wie es nach
 * „Übernehmen“ aussieht, mit denselben Eingaben wie die Schätzung darüber. Rein, ohne React.
 */
import type { Tournament } from '../../../types/tournament';
import { createPlanTimer } from '../../../core/generators/scheduleGenerator';
import { DEFAULT_VALUES } from '../../../constants/tournamentOptions';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { effectiveRoundCount } from '../../../core/generators/repeatRounds';
import { shownFinals } from '../model/finalsChoices';
import { applyFollowedFinals } from '../model/finalsSelection';
import { groupPlanInput } from './groupPlanEstimate';
import { FALLBACK_CLOCK, roundRobinPlanInput } from './roundCountEstimate';
import { effectiveFinalsPreset, evenSizes, type PlannedSetup, type RecommendationPlanner } from './smartConfigCalculator';

/** Spielstruktur, die die Empfehlung nennt (@W4-021); ohne mindestens 2 Gruppen keine. */
function structureOf(form: Partial<Tournament>, teams: number): Pick<PlannedSetup, 'groupCount' | 'finalsPlan'> {
  const groups = form.numberOfGroups ?? 0;
  if (form.groupSystem !== 'groupsAndFinals' || groups < 2) { return {}; }
  // @TM-229: gerechnet wird, was gespielt würde (abgeleitete Wahl), nicht das alte Gespeicherte
  const preset = shownFinals(form)?.config.preset ?? 'none';
  return { groupCount: groups, finalsPlan: effectiveFinalsPreset(evenSizes(teams, groups), preset) };
}

export function createRecommendationPlanner(formData: Partial<Tournament>): RecommendationPlanner {
  // fehlende Angaben zählen wie ihre Vorgabe, wie beim Speichern und beim Vergleich der Eingaben (@W4-056)
  const { numberOfFields, groupPhaseGameDuration, groupPhaseBreakDuration } = TournamentCreationService.draftFrom(formData);
  const plan = (teams: number, fields: number): PlannedSetup | null => {
    // „Übernehmen“ setzt die Teamzahl (die Finalrunde folgt ihr wie im Assistenten) und dann die Felderzahl
    const form = {
      ...applyFollowedFinals(formData, { ...formData, numberOfTeams: teams }, 'numberOfTeams').form,
      numberOfFields: fields,
    };
    const input = form.groupSystem === 'groupsAndFinals'
      ? groupPlanInput(form)
      : teams > 1 ? roundRobinPlanInput(form, teams, effectiveRoundCount(form), FALLBACK_CLOCK) : null;
    if (input === null) { return null; }
    try {
      const time = createPlanTimer(input);
      if (time({ groupPhaseGameDuration: input.groupPhaseGameDuration, groupPhaseBreakDuration: input.groupPhaseBreakDuration }).matches === 0) {
        return null;
      }
      return { time, ...structureOf(form, teams) };
    } catch {
      return null; // nicht erzeugbar: die Karte sagt es („kein Spielplan erzeugen“)
    }
  };
  return Object.assign(plan, {
    entered: { fields: numberOfFields, gameDuration: groupPhaseGameDuration, breakDuration: groupPhaseBreakDuration ?? DEFAULT_VALUES.groupPhaseBreakDuration },
  });
}
