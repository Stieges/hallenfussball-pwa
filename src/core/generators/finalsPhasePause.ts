/**
 * @W4-026 / @W4-010: die Pause zwischen Gruppenphase und Finalrunde. Beim Erzeugen wird sie so lang, dass jedes Team vor
 * seinem ersten K.-o.-Spiel die Mindestpause hat; die Zeile dazu wird aus dem Plan abgeleitet, nie gespeichert. Rein.
 */
import type { SlotSource } from '../models/schemas/MatchSlotSchema';
import type { Tournament } from '../../types/tournament';
import { calculateTotalMatchDuration } from './scheduleHelpers';
import type { ScheduledMatch } from './scheduleTypes';

export interface PhasePause {
  from: Date;
  to: Date;
  /** Die Länge kommt von der Mindestpause eines Teams (Grund nur für die Turnierleitung). */
  mindestpause: boolean;
}

interface GroupEnd { group?: string; end: number }
interface FinalStart { start: number; originA?: SlotSource; originB?: SlotSource }

/** Eine unbekannte Herkunft (etwa „beste Zweite“) kann aus jeder Gruppe kommen. */
const mayComeFrom = (origin: SlotSource | undefined, group: string): boolean =>
  origin?.kind === 'unknown' || (origin?.kind === 'groupRank' && origin.group === group);

/**
 * Pause zwischen Ende der Gruppenphase und erstem K.-o.-Anstoß: mindestens die eingestellte, sonst so lang, dass zwischen
 * dem letzten Spiel jeder Gruppe und ihrem frühesten K.-o.-Spiel `gapMs` liegen.
 */
export function requiredPhasePauseMs(
  groupEnds: readonly GroupEnd[],
  finals: readonly FinalStart[],
  gapMs: number,
  configuredMs: number,
): number {
  const phaseEnd = Math.max(...groupEnds.map((entry) => entry.end));
  const firstKickoff = Math.min(...finals.map((match) => match.start));
  const lastByGroup = new Map<string, number>();
  for (const { group = '', end } of groupEnds) {
    lastByGroup.set(group, Math.max(end, lastByGroup.get(group) ?? end));
  }
  let required = configuredMs;
  for (const [group, end] of lastByGroup) {
    const starts = finals
      .filter((match) => mayComeFrom(match.originA, group) || mayComeFrom(match.originB, group))
      .map((match) => match.start);
    if (starts.length > 0) {
      required = Math.max(required, gapMs - (phaseEnd - end) - (Math.min(...starts) - firstKickoff));
    }
  }
  return required;
}

const playingMs = (t: Tournament): number =>
  calculateTotalMatchDuration(t.groupPhaseGameDuration, t.gamePeriods ?? 1, t.halftimeBreak ?? 0) * 60000;

/** Freie Zeit, die ein Team bei der Mindestpause des Turniers braucht (Werte der Gruppenphase). */
function gapMs(t: Tournament): number {
  const slots = t.minRestSlots ?? 1;
  const changeover = (t.groupPhaseBreakDuration ?? 0) * 60000;
  return slots === 0 ? 0 : slots * (playingMs(t) + changeover) + changeover;
}

/** Die nötige Pause eines Plans; `at` wählt die Anstoßzeit (aktuell oder geplant). */
export function phasePauseMs(
  tournament: Tournament,
  groupMatches: readonly ScheduledMatch[],
  finals: readonly ScheduledMatch[],
  at: (match: ScheduledMatch) => number = (match) => match.startTime.getTime(),
): number {
  return requiredPhasePauseMs(
    groupMatches.map((match) => ({ group: match.group, end: at(match) + playingMs(tournament) })),
    finals.map((match) => ({ start: at(match), originA: match.originA, originB: match.originB })),
    gapMs(tournament),
    (tournament.breakBetweenPhases ?? 0) * 60000,
  );
}

/**
 * Die Zeile vor der Finalrunde: steht, wenn zwischen dem Ende der Gruppenphase (Anstoß + Gesamtdauer) und dem ersten
 * K.-o.-Anstoß freie Zeit liegt. „Mindestpause“ nur, wenn die geplante Lücke genau die errechnete ist, länger als die
 * eingestellte, und alle Spiele einen gespeicherten Anstoß tragen.
 */
export function derivePhasePause(tournament: Tournament, matches: readonly ScheduledMatch[]): PhasePause | undefined {
  const group = matches.filter((match) => match.phase === 'groupStage');
  const finals = matches.filter((match) => match.phase !== 'groupStage');
  if (group.length === 0 || finals.length === 0) {
    return undefined;
  }
  const playing = playingMs(tournament);
  const from = Math.max(...group.map((match) => match.startTime.getTime())) + playing;
  const to = Math.min(...finals.map((match) => match.startTime.getTime()));
  if (to <= from) {
    return undefined;
  }
  const planned = (match: ScheduledMatch): number => new Date(match.originalStart ?? match.startTime).getTime();
  const gap = Math.min(...finals.map(planned)) - (Math.max(...group.map(planned)) + playing);
  const untimed = new Set(tournament.matches.filter((match) => !match.scheduledTime).map((match) => match.id));
  const mindestpause = gap > (tournament.breakBetweenPhases ?? 0) * 60000
    && gap === phasePauseMs(tournament, group, finals, planned)
    && matches.every((match) => !untimed.has(match.id));
  return { from: new Date(from), to: new Date(to), mindestpause };
}
