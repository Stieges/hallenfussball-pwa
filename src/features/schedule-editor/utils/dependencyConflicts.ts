/**
 * @ZP-120: Ein Spiel darf nicht beginnen, bevor das Spiel endet, aus dem sein Teilnehmer kommt.
 *
 * Die Herkunft steht in den Slots des Spiels; Namen und Runden werden nicht ausgewertet. Beim Gruppenplatz zählt das
 * zuletzt endende offene Spiel der Gruppe. Je Spiel und Herkunft gibt es höchstens eine Meldung.
 * Abgesetzte Spiele zählen nicht: Sie werden nie gespielt und rücken niemanden weiter (das Nachfolgespiel wird von Hand
 * besetzt); für „Gruppe abschließen“ gelten sie ebenfalls als erledigt (@W2A-055).
 */
import i18next from 'i18next';
import { ensureMatchNumbers } from '../../../core/models/matchNumbers';
import { groupKeyOf, isSingleGroupId } from '../../../core/models/standingsGroups';
import type { MatchSlot, SlotSource } from '../../../core/models/schemas/MatchSlotSchema';
import { matchDurationMinutes, type ShiftTimingRules } from '../../../core/services/scheduleShift';
import { matchLabelText } from '../../../core/view/originText';
import type { Match } from '../../../types/tournament';
import type { ScheduleConflict } from '../types';

const MINUTE_MS = 60_000;

const isDone = (match: Match): boolean => match.matchStatus === 'finished' || match.matchStatus === 'skipped';

const isGroupGame = (match: Match): boolean => (match.phase ?? (match.isFinal ? 'final' : 'groupStage')) === 'groupStage';

function startOf(match: Match): number | undefined {
  if (!match.scheduledTime) { return undefined; }
  const ms = new Date(match.scheduledTime).getTime();
  return Number.isNaN(ms) ? undefined : ms;
}

/**
 * Herkunft, aus der das Team einer Seite heute kommt. Nach „Neu besetzen“ gibt es keine; nach „Weiterkommen festlegen“
 * und beim Ersatzteam gilt die Herkunft des Platzes weiter.
 */
function currentSource(slot: MatchSlot, origin: SlotSource | undefined): SlotSource | undefined {
  if (slot.kind === 'pending') { return slot.source; }
  if (slot.assignedBy === 'reassigned') { return undefined; }
  return slot.assignedBy === undefined ? slot.resolvedFrom : origin ?? slot.resolvedFrom;
}

/** Spiele, auf deren Ende die Herkunft wartet; der Schlüssel benennt die Herkunft (gleich für beide Seiten). */
function feedersOf(source: SlotSource, matches: readonly Match[]): { key: string; games: Match[] } | undefined {
  if (source.kind === 'matchResult') {
    return { key: `match:${source.matchId}`, games: matches.filter((m) => m.id === source.matchId) };
  }
  if (source.kind !== 'groupRank') { return undefined; } // unbekannte Art (@TM-183)
  const key = groupKeyOf(source.group);
  const groupGames = matches.filter(isGroupGame);
  const own = groupGames.filter((m) => groupKeyOf(m.group) === key);
  // „Jeder gegen jeden“: die Spiele tragen keine Gruppe, die Herkunft nennt trotzdem eine
  const games = own.length === 0 && groupGames.every((m) => isSingleGroupId(m.group)) ? groupGames : own;
  return { key: `group:${key}`, games };
}

export function detectDependencyConflicts(matches: readonly Match[], timing: ShiftTimingRules): ScheduleConflict[] {
  const numbers = new Map(ensureMatchNumbers(matches).map((m) => [m.id, m.matchNumber]));
  // Name wie im Spielplan: Rundenname, sonst „Spiel N“
  const nameOf = (match: Match): string => match.label
    ? matchLabelText(match.label)
    : i18next.t('tournament:slot.matchNumber', { number: numbers.get(match.id) });
  const endOf = (match: Match): number | undefined => {
    const start = startOf(match);
    return start === undefined ? undefined : start + matchDurationMinutes(match, timing) * MINUTE_MS;
  };

  const conflicts = new Map<string, ScheduleConflict>();
  for (const match of matches) {
    const start = startOf(match);
    if (start === undefined || isDone(match)) { continue; }
    for (const source of [currentSource(match.slotA, match.originA), currentSource(match.slotB, match.originB)]) {
      const feeders = source && feedersOf(source, matches);
      if (!feeders) { continue; }
      let last: { match: Match; end: number } | undefined;
      for (const game of feeders.games) {
        const end = isDone(game) || game.id === match.id ? undefined : endOf(game);
        if (end !== undefined && (!last || end > last.end)) { last = { match: game, end }; }
      }
      if (!last || start >= last.end) { continue; }
      // Kennung aus Spiel und Herkunft, nicht aus dem Vorgänger: ein bestehender Verstoß bleibt derselbe (@ZP-105)
      const id = `dependency_violation-${match.id}-${feeders.key}`;
      const names = { match: nameOf(match), previous: nameOf(last.match) };
      conflicts.set(id, {
        id,
        type: 'dependency_violation',
        severity: 'warning',
        matchIds: [last.match.id, match.id],
        message: i18next.t('tournament:scheduleEditor.dependencyViolation', names),
        suggestion: i18next.t('tournament:scheduleEditor.dependencySuggestion', names),
      });
    }
  }
  return [...conflicts.values()];
}
