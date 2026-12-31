/**
 * Was die Frage „Wie viele Teams spielen die Finalrunde?“ speichert (Record Turniermodi, @TM-004, @TM-177, @TM-229,
 * @TM-245, @TM-246). Reine Rechnung. Jede Änderung geht von der angezeigten (abgeleiteten) Wahl aus und schreibt
 * `preset` und `placements` zusammen; die Voreinstellung des Assistenten trägt kein `placements`. Daran ist auch eine
 * selbst gewählte „Keine Finalrunde“ zu erkennen (`placements: []`, @TM-248).
 */
import { possiblePlacements } from '../../../core/generators/finalsChoice';
import { defaultPlacements } from '../../../core/generators/playoffGenerator';
import { finalsConfigWithPreset } from '../../../core/models/finalsDefaults';
import type { FinalsConfig, FinalsPreset, Tournament } from '../../../types/tournament';
import { finalsChoices, plannedGroupSizes, shownFinals } from './finalsChoices';

/** Die gespielten Platzierungsspiele dieser Einstellung (die gewählten bzw. die der Vorlage), soweit möglich. */
export function appliedPlacements(config: FinalsConfig, groupSizes: readonly number[]): number[] {
  const possible = possiblePlacements(config.preset, groupSizes);
  return (config.placements ?? defaultPlacements(config.preset)).filter((place) => possible.includes(place));
}

/** Die Turnierleitung wählt eine Feldgröße: Platz 3 ist vorgewählt. */
export function chooseFinalsPreset(data: Partial<Tournament>, preset: FinalsPreset): FinalsConfig {
  return {
    ...finalsConfigWithPreset(data.finalsConfig, preset, data),
    placements: appliedPlacements({ preset }, plannedGroupSizes(data)),
  };
}

export function chooseFinalsPlacement(data: Partial<Tournament>, place: number, on: boolean): FinalsConfig {
  const shown = shownFinals(data)?.config ?? { preset: 'none' };
  // @TM-249: auch gewählte, gerade unmögliche Plätze bleiben, bis jemand genau sie abwählt
  const before = shown.placements ?? appliedPlacements(shown, plannedGroupSizes(data));
  const placements = on ? [...before, place] : before.filter((entry) => entry !== place);
  return {
    ...finalsConfigWithPreset(data.finalsConfig, shown.preset, data),
    placements: [...new Set(placements)].sort((a, b) => a - b),
  };
}

/** Meldung nach einer Änderung, die der Assistent selbst vorgenommen hat. */
export interface FinalsNotice {
  kind: 'groups' | 'preset' | 'placements';
  preset: FinalsPreset;
  /** Bei `placements`: die abgewählten Plätze. */
  places: number[];
  /** Stand, zu dem die Meldung gehört; ändert er sich, verfällt sie. */
  groups: number | undefined;
  teams: number | undefined;
}

export interface FollowedFinals {
  finalsConfig?: FinalsConfig;
  notice?: FinalsNotice;
}

export type FinalsTrigger = 'groupSystem' | 'numberOfGroups' | 'numberOfTeams';

function defaultConfig(prev: Partial<Tournament>, preset: FinalsPreset): FinalsConfig {
  const { placements: _chosen, ...config } = finalsConfigWithPreset(prev.finalsConfig, preset, prev);
  return config;
}

function isPossible(data: Partial<Tournament>, config: FinalsConfig): boolean {
  if (config.preset === 'none') { return true; }
  const preset = config.preset === 'all-places' ? 'top-4' : config.preset;
  return finalsChoices({ ...data, finalsConfig: config }).offers
    .some((offer) => offer.preset === preset && offer.reason === undefined);
}

/** Ob die Voreinstellung bzw. die eigene Wahl nach einer Änderung von Turnierform, Gruppen- oder Teamzahl noch gilt. */
export function followFinals(prev: Partial<Tournament>, next: Partial<Tournament>, trigger: FinalsTrigger): FollowedFinals {
  if (next.groupSystem !== 'groupsAndFinals') { return {}; }
  const fallback = finalsChoices(next).defaultPreset;
  if (trigger === 'groupSystem') {
    return prev.groupSystem === 'groupsAndFinals' ? {} : { finalsConfig: defaultConfig(prev, fallback) };
  }
  if (prev[trigger] === next[trigger]) { return {}; }
  // @TM-248: die selbst gewählte „Keine Finalrunde“ passt zu jeder Gruppenzahl und bleibt
  if (prev.finalsConfig?.preset === 'none' && prev.finalsConfig.placements !== undefined) { return {}; }

  const before = shownFinals(prev)?.config ?? { preset: 'none' };
  const state = { groups: next.numberOfGroups, teams: next.numberOfTeams };
  const notice = (kind: FinalsNotice['kind'], preset: FinalsPreset, places: number[] = []): FinalsNotice =>
    ({ kind, preset, places, ...state });
  const nextSizes = plannedGroupSizes(next);
  // @TM-229: verglichen wird das Gespeicherte -- ein altes „Alle Plätze“ oder „Top 8“ ist nie die unberührte Voreinstellung
  const followsDefault = prev.finalsConfig?.placements === undefined
    && (prev.finalsConfig?.preset ?? 'none') === finalsChoices(prev).defaultPreset;

  if (trigger === 'numberOfGroups' || followsDefault || !isPossible(next, before)) {
    const finalsConfig = defaultConfig(prev, fallback);
    const changed = before.preset !== fallback
      || appliedPlacements(before, plannedGroupSizes(prev)).join() !== appliedPlacements(finalsConfig, nextSizes).join();
    // die still folgende Voreinstellung (@TM-246) braucht keine Meldung
    const silent = !changed || (trigger === 'numberOfTeams' && followsDefault);
    return { finalsConfig, ...(silent ? {} : { notice: notice(trigger === 'numberOfGroups' ? 'groups' : 'preset', fallback) }) };
  }

  // die eigene Wahl bleibt; nur unmögliche Platzierungsspiele entfallen
  const chosen = prev.finalsConfig?.placements;
  if (chosen === undefined) {
    // altes „Alle Plätze“: nichts umschreiben (Plätze kommen mit genug Teams zurück), aber sagen, was wegfällt
    const stillPossible = possiblePlacements(before.preset, nextSizes);
    const gone = appliedPlacements(before, plannedGroupSizes(prev)).filter((place) => !stillPossible.includes(place));
    return prev.finalsConfig && gone.length > 0 ? { notice: notice('placements', prev.finalsConfig.preset, gone) } : {};
  }
  const possible = possiblePlacements(before.preset, nextSizes);
  const removed = chosen.filter((place) => !possible.includes(place));
  if (removed.length === 0) { return {}; }
  return {
    finalsConfig: {
      ...finalsConfigWithPreset(prev.finalsConfig, before.preset, prev),
      placements: chosen.filter((place) => possible.includes(place)),
    },
    notice: notice('placements', before.preset, removed),
  };
}

/**
 * Das Formular nach der Änderung samt der Finalrunde, die ihr folgt – dieselbe Rechnung für den Assistenten und für die
 * Zeit-Empfehlung („wie nach Übernehmen“, @W4-054).
 */
export function applyFollowedFinals(
  prev: Partial<Tournament>, next: Partial<Tournament>, trigger: FinalsTrigger,
): { form: Partial<Tournament>; notice?: FinalsNotice } {
  const { finalsConfig, notice } = followFinals(prev, next, trigger);
  return { form: finalsConfig ? { ...next, finalsConfig } : next, notice };
}
