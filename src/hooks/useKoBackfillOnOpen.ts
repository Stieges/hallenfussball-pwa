/**
 * @TM-251 ohne Konto: Beim Öffnen eines Turniers fehlende Sieger und Gruppenplätze nachtragen -- ohne eigene Rechenregel.
 * - K.-o.: Jedes entschiedene Vorgängerspiel eines offenen Platzes bekommt dieselbe Vormerkung wie nach einem Spielende
 *   (`koResolutionQueue`); rechnen und speichern tut `useKoResolutionAfterAck`.
 * - Gruppen: Nur abgeschlossene Gruppen („Gruppe abschließen“, @TM-044), mit derselben Besetzung wie beim Abschluss
 *   (`placeFollowUps`), und nur offene Plätze. Eine veraltete Rangfolge gehört `useAutoRecompletion`.
 * Ist nichts offen, wird nichts gelesen und nichts geschrieben. Ein nicht lesbarer Gerätespeicher ändert nichts; das
 * nächste Öffnen versucht es wieder. Im Konto passiert hier nichts.
 */
import { useEffect, useRef } from 'react';
import type { Match, Tournament } from '../types/tournament';
import type { MatchUpdate } from '../core/models/types';
import { applyEngineOverlay, engineOverlayFields, withAdvancement, type EngineOverlayFields } from '../core/match/client';
import { GUEST_ACCOUNT_ID } from '../core/match/client/guestEngineEntries';
import { isPendingSlot, slotSource } from '../core/models/matchSlot';
import { groupKeyOf } from '../core/models/standingsGroups';
import { groupsToRecomplete } from '../core/services/followUps';
import { placeFollowUps } from '../core/services/followUpPlacement';
import { isTournamentClosed } from '../core/services/lifecycle';
import { activeCompletion } from '../core/standings/groupCompletions';
import { getMatchWinner } from '../utils/calculations';
import type { MatchEngineContextValue } from '../features/match-engine/matchEngineContextInstance';
import { useMatchEngineContextOptional } from '../features/match-engine/useMatchEngineContext';
import { ensureLocalEngineCopies } from '../features/match-engine/useEnsureLocalEngineMatches';
import { buildValidMatches } from './engineMatchModel';
import { enqueueKo, openCheckId } from './koResolutionQueue';

/** Die offenen Seiten der Finalrunde: woher ihr Team kommen soll. */
const openSources = (matches: readonly Match[]) => matches
  .filter((match) => match.isFinal)
  .flatMap((match) => [match.slotA, match.slotB])
  .filter(isPendingSlot)
  .flatMap((slot) => slotSource(slot) ?? []);

/** Das Turnier mit den Einträgen dieses Geräts: ohne Konto stehen Stand und Status nur dort. */
function withLocalResults(context: MatchEngineContextValue, tournament: Tournament): Tournament {
  const raw = new Map(tournament.matches.map((match) => [match.id, match]));
  const overlays = new Map<string, EngineOverlayFields>();
  for (const entry of buildValidMatches(tournament)) {
    const view = context.engine.view(entry.matchId);
    const match = raw.get(entry.externalId);
    if (view && view.log.length > 0 && match) {
      overlays.set(entry.externalId, withAdvancement(engineOverlayFields(view, entry.ctx), match, true));
    }
  }
  return applyEngineOverlay(tournament, overlays);
}

/** Offene Gruppenplätze abgeschlossener Gruppen, besetzt wie beim Abschluss. */
function missingGroupPlaces(state: Tournament, groups: ReadonlySet<string>): MatchUpdate[] {
  const outdated = new Set(groupsToRecomplete(state, { local: true }));
  let next = state;
  const updates = new Map<string, MatchUpdate>();
  for (const groupId of groups) {
    const completion = activeCompletion(next, groupId);
    if (completion === undefined || outdated.has(groupId)) {
      continue;
    }
    const placed = placeFollowUps(next, groupId, completion.ranking, completion.openRanks);
    // nur bisher offene Plätze: umbesetzen und leeren bleibt dem Abschluss selbst
    for (const { matchId, side, result } of placed.changed) {
      const match = placed.tournament.matches.find((candidate) => candidate.id === matchId);
      if (result !== 'assigned' || !match) {
        continue;
      }
      const slot = side === 'A' ? { slotA: match.slotA } : { slotB: match.slotB };
      updates.set(matchId, { ...updates.get(matchId), id: matchId, ...slot });
    }
    next = placed.tournament;
  }
  return [...updates.values()];
}

async function backfill(context: MatchEngineContextValue, tournament: Tournament, save: (updates: MatchUpdate[]) => Promise<unknown>): Promise<void> {
  const sources = openSources(tournament.matches);
  if (sources.length === 0 || isTournamentClosed(tournament)) {
    return;
  }
  await ensureLocalEngineCopies(context, tournament);
  const state = withLocalResults(context, tournament);

  const predecessors = new Set(sources.flatMap((source) => (source.kind === 'matchResult' ? [source.matchId] : [])));
  const decided = buildValidMatches(state).filter((entry) => {
    const match = predecessors.has(entry.externalId) ? state.matches.find((m) => m.id === entry.externalId) : undefined;
    return match?.matchStatus === 'finished' && getMatchWinner(match) !== null;
  });
  for (const entry of decided) {
    enqueueKo(context.accountId, tournament.id, { eventId: openCheckId(entry.matchId), matchId: entry.matchId });
  }

  const groups = new Set(sources.flatMap((source) => (source.kind === 'groupRank' ? [groupKeyOf(source.group)] : [])));
  const updates = missingGroupPlaces(state, groups);
  if (updates.length > 0) {
    await save(updates);
  }
}

export function useKoBackfillOnOpen(tournament: Tournament | null, save: (updates: MatchUpdate[]) => Promise<unknown>): void {
  const context = useMatchEngineContextOptional();
  const tournamentRef = useRef(tournament);
  tournamentRef.current = tournament;
  const saveRef = useRef(save);
  saveRef.current = save;
  const openedId = tournament && tournament.matches.length > 0 ? tournament.id : undefined;

  useEffect(() => {
    const current = tournamentRef.current;
    if (!current || !context || openedId === undefined || context.accountId !== GUEST_ACCOUNT_ID) {
      return;
    }
    // `save` gehört zu diesem Turnier; ein Fehlschlag ist dort schon gemeldet (@TM-252)
    void backfill(context, current, saveRef.current).catch(() => undefined);
  }, [context, openedId]);
}
