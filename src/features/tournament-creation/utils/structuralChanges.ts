import type { Tournament } from '../../../types/tournament';
import { effectiveRoundCount } from '../../../core/generators/repeatRounds';
import { effectiveHostTeamIds } from '../../../core/models/hostTeams';

/** Finalrunden-Einstellung in fester Reihenfolge: Schlüssel und Plätze sortiert, sonst zählt „wieder gesetzt“ als Änderung. */
function finalsSignature(config: Tournament['finalsConfig']): string {
  // Ohne Finalrunde liest der Generator nichts davon: „selbst gewählt“ (`placements: []`, @TM-248) ändert den Plan nicht
  if ((config?.preset ?? 'none') === 'none') { return 'none'; }
  const ordered = (value: unknown): unknown => {
    if (Array.isArray(value)) { return value.map(ordered).sort(); }
    if (value === null || typeof value !== 'object') { return value; }
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, ordered(entry)]));
  };
  return JSON.stringify(ordered(config)) ?? '';
}

/** E2 + Controller-Ruling Fixrunde 2: Struktur = alles, was die Generatoren
 *  außer Metadaten lesen — Teams, Felder, Modus, Gruppen, Finalrunde,
 *  Startzeit und Datum. Übrige Metadaten (Name, Ort, Texte) zählen nicht. */
export function hasStructuralChanges(current: Tournament, next: Tournament): boolean {
  const teamSignature = (t: Tournament): string =>
    [...t.teams]
      .map((team) => `${team.id}:${team.isRemoved ? 1 : 0}:${team.group ?? ''}`)
      .sort()
      .join('|');
  // Namen ändern den Plan nicht (@GB-027): von den Gruppen zählt nur die Feldzuordnung, von den Schiedsrichtern alles
  // außer den Namen. Eine Liste ohne Feldzuordnung (so legt der Schritt „Gruppen & Felder“ sie an) gleicht keiner Liste.
  const groupSignature = (t: Tournament): string =>
    JSON.stringify(t.groups?.some((group) => group.allowedFieldIds) ? t.groups.map((group) => [group.id, group.allowedFieldIds]) : undefined);
  const refereeSignature = (t: Tournament): string => {
    const { refereeNames: _names, ...structure } = t.refereeConfig ?? {};
    return JSON.stringify(structure);
  };
  return (
    teamSignature(current) !== teamSignature(next) ||
    current.numberOfFields !== next.numberOfFields ||
    current.mode !== next.mode ||
    current.tournamentType !== next.tournamentType ||
    current.groupSystem !== next.groupSystem ||
    current.groupPhaseGameDuration !== next.groupPhaseGameDuration ||
    current.groupPhaseBreakDuration !== next.groupPhaseBreakDuration ||
    current.finalRoundGameDuration !== next.finalRoundGameDuration ||
    current.finalRoundBreakDuration !== next.finalRoundBreakDuration ||
    current.breakBetweenPhases !== next.breakBetweenPhases ||
    current.numberOfGroups !== next.numberOfGroups ||
    current.date !== next.date ||
    current.timeSlot !== next.timeSlot ||
    current.startTime !== next.startTime ||
    current.gamePeriods !== next.gamePeriods ||
    current.halftimeBreak !== next.halftimeBreak ||
    current.minRestSlots !== next.minRestSlots ||
    effectiveRoundCount(current) !== effectiveRoundCount(next) || // @TM-152: Rundenzahl legt die Spielzahl fest
    // @W4-049: Markierung und Eröffnung legen den Plan fest, auch im veröffentlichten Turnier
    JSON.stringify(effectiveHostTeamIds(current.hostTeamIds, current.teams)) !== JSON.stringify(effectiveHostTeamIds(next.hostTeamIds, next.teams)) ||
    (current.openingMode ?? '') !== (next.openingMode ?? '') ||
    current.useDFBKeys !== next.useDFBKeys ||
    current.dfbKeyPattern !== next.dfbKeyPattern ||
    groupSignature(current) !== groupSignature(next) ||
    finalsSignature(current.finalsConfig) !== finalsSignature(next.finalsConfig) ||
    JSON.stringify(current.finals) !== JSON.stringify(next.finals) ||
    refereeSignature(current) !== refereeSignature(next)
  );
}
