/**
 * Stand der Einträge auf diesem Gerät, den „Weiterkommen festlegen“ ohne Konto braucht (hf-pt8f): das Spiel selbst und seine
 * Folgespiele. Das Lesen der Folgespiele teilt sich `useKoResolutionAfterAck` mit diesem Weg.
 */
import type { Tournament } from '../types/tournament';
import { engineOverlayFields, type EngineOverlayFields, type MatchEngineView } from '../core/match/client';
import type { MatchEngineContextValue } from '../features/match-engine/matchEngineContextInstance';
import { slotSource } from '../core/models/matchSlot';
import { buildValidMatches, type ValidMatchEntry } from './engineMatchModel';

export interface FollowUpView {
  entry: ValidMatchEntry;
  view: MatchEngineView | null | undefined;
  /** Die Einträge des Folgespiels ließen sich nicht lesen. */
  unreadable: boolean;
}

/** Die Finalrunden-Spiele, deren Seiten aus `sourceIds` kommen, mit ihren Einträgen (bei Bedarf geladen). */
export async function readFollowUpViews(
  context: MatchEngineContextValue,
  tournament: Tournament,
  sourceIds: readonly string[],
): Promise<FollowUpView[]> {
  const sources = new Set(sourceIds.map((id) => id.toLowerCase()));
  const followUps = new Set(tournament.matches
    .filter((match) => match.isFinal && [match.slotA, match.slotB].some((slot) => {
      const source = slotSource(slot);
      return source?.kind === 'matchResult' && sources.has(source.matchId.toLowerCase());
    }))
    .map((match) => match.id));
  const views: FollowUpView[] = [];
  for (const entry of buildValidMatches(tournament).filter((candidate) => followUps.has(candidate.externalId))) {
    if (!context.engine.view(entry.matchId)) {
      try {
        await context.engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
      } catch {
        views.push({ entry, view: undefined, unreadable: true });
        continue;
      }
    }
    views.push({ entry, view: context.engine.view(entry.matchId), unreadable: false });
  }
  return views;
}

/** `localState` für `setAdvancement`; wirft, wenn etwas nicht lesbar ist (dann wird nichts geschrieben). */
export async function readAdvancementLocalState(
  context: MatchEngineContextValue,
  tournament: Tournament,
  matchId: string,
): Promise<ReadonlyMap<string, EngineOverlayFields>> {
  const own = buildValidMatches(tournament).find((entry) => entry.externalId === matchId);
  if (!own) {
    throw new Error(`Weiterkommen festlegen: Spiel ${matchId} hat keine Einträge`);
  }
  await context.engine.ensureMatch(own.matchId, own.ctx, tournament.id);
  const view = context.engine.view(own.matchId);
  if (!view) {
    throw new Error(`Weiterkommen festlegen: Einträge zu Spiel ${matchId} nicht lesbar`);
  }
  const state = new Map<string, EngineOverlayFields>([[matchId, engineOverlayFields(view, own.ctx)]]);
  for (const follow of await readFollowUpViews(context, tournament, [matchId])) {
    if (follow.unreadable) {
      throw new Error(`Weiterkommen festlegen: Folgespiel ${follow.entry.externalId} nicht lesbar`);
    }
    if (follow.view && follow.view.log.length > 0) {
      state.set(follow.entry.externalId, engineOverlayFields(follow.view, follow.entry.ctx));
    }
  }
  return state;
}
