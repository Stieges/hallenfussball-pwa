/**
 * „Uhrzeiten vergeben“: aus den geplanten Spielen (Belegung: wer, Feld, Zeitfenster) die Anstoßzeiten. Getrennt vom
 * Planen der Spiele, damit die Zeit-Empfehlung denselben Plan mit anderen Zeiten neu takten kann (@W4-054). Rein.
 */
import type { Match, Tournament } from '../../types/tournament';
import { addMinutes, scheduleMatches } from './scheduleHelpers';
import { phasePauseMs } from './finalsPhasePause';
import type { ScheduledMatch } from './scheduleTypes';

/** Anstoßzeiten für neu geplante Spiele: erst die Gruppenphase, danach die Finalrunde. */
export function timeGeneratedMatches(
  tournament: Tournament,
  planned: { groupStageMatches: Match[]; finalMatches: Match[] },
  startTime: Date,
  locale: 'de' | 'en',
): ScheduledMatch[] {
  const scheduledGroupStage = scheduleMatches({
    matches: planned.groupStageMatches,
    startTime,
    numberOfFields: tournament.numberOfFields,
    gameDuration: tournament.groupPhaseGameDuration,
    breakDuration: tournament.groupPhaseBreakDuration ?? 0,
    gamePeriods: tournament.gamePeriods ?? 1,
    halftimeBreak: tournament.halftimeBreak ?? 0,
    phase: 'groupStage',
    teams: tournament.teams,
    locale,
    startMatchNumber: 1,
    groups: tournament.groups,
    keepEmptySlots: true, // @W4-051: leere Zeitfenster der Gruppenphase sind eingeplante Pausen
  });
  const scheduledFinals = scheduleFinalMatches(
    planned.finalMatches,
    scheduledGroupStage,
    startTime,
    tournament,
    locale,
    true, // @W4-026: nur beim Erzeugen verlängert die Mindestpause die Pause vor der Finalrunde
  );
  return [...scheduledGroupStage, ...scheduledFinals];
}

/** Anstoßzeiten der Finalrunde hinter einer schon getakteten Gruppenphase (auch Lesepfad, @TM-181). */
export function scheduleFinalMatches(
  finalMatches: Match[],
  scheduledGroupStage: ScheduledMatch[],
  startTime: Date,
  tournament: Tournament,
  locale: 'de' | 'en',
  extendForMinRest = false,
): ScheduledMatch[] {
  if (finalMatches.length === 0) {
    return [];
  }

  const groupStageEnd = scheduledGroupStage[scheduledGroupStage.length - 1]?.endTime ?? startTime;
  const breakBetweenPhases = tournament.breakBetweenPhases ?? 0;
  const finalStartTime = addMinutes(groupStageEnd, breakBetweenPhases);

  // höchste Nummer der Gruppenphase, nicht die des letzten Listeneintrags (gespeicherte Spiele in beliebiger Reihenfolge)
  const startMatchNumber = Math.max(0, ...scheduledGroupStage.map((m) => m.matchNumber)) + 1;

  const scheduleFrom = (kickoff: Date): ScheduledMatch[] => scheduleMatches({
    matches: finalMatches,
    startTime: kickoff,
    numberOfFields: tournament.numberOfFields,
    gameDuration: tournament.finalRoundGameDuration ?? tournament.groupPhaseGameDuration,
    breakDuration: tournament.finalRoundBreakDuration ?? tournament.groupPhaseBreakDuration ?? 0,
    gamePeriods: tournament.gamePeriods ?? 1,
    halftimeBreak: tournament.halftimeBreak ?? 0,
    phase: 'final',
    teams: tournament.teams,
    locale,
    startMatchNumber,
    groups: tournament.groups,
    keepEmptySlots: true, // @W4-010: leere Zeitfenster der Finalrunde sind die eingeschobene Pause
  });

  const planned = scheduleFrom(finalStartTime);
  if (!extendForMinRest) {
    return planned;
  }
  const pause = phasePauseMs(tournament, scheduledGroupStage, planned);
  return pause > breakBetweenPhases * 60000 ? scheduleFrom(new Date(groupStageEnd.getTime() + pause)) : planned;
}
