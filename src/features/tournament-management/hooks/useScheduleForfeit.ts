/**
 * useScheduleForfeit (B-12): „nicht angetreten“ und „Wertung zurücknehmen“ im Spielplan der Turnierleitung.
 * `ensureMatch` → `catchUp` (@FU-146: beim Werten höchstens `NACHLESE_GRENZE_MS`) → Status aus der Engine-Ansicht DANACH (wie die Schnelleingabe) → Rückfrage → Befehl.
 * - markieren (@SL-174, derselbe Dialog im Spielplan und im Cockpit): nur aus `scheduled` (@FU-119), nur Turnierleitung (@SL-118, @HE-042); Auswahl Team A / Team B / beide, Rückfrage
 *   mit der Wertung der Einstellung (`forfeitResultFor`, @W2A-025) → `MatchCommands.forfeit` (`RESULT_ENTRY` mit `forfeit`).
 *   „Team ist abgereist“ (@W2A-023): zusätzlich je noch nicht begonnenem Spiel des Teams ein solcher Eintrag; angepfiffene Spiele
 *   werden übersprungen (@FU-119), gespielte bleiben unverändert.
 * - zurücknehmen: nur bei einer Wertung (letzte Überschreibung `forfeit`), Rückfrage → `reopen` (@W2A-026).
 *   Fehlten in der Finalrunde beide, öffnet danach „Weiterkommen festlegen“ (`MatchAdvancementContext`, @TM-062).
 * Szenarien: @W2A-022, @W2A-024, @W2A-025, @W2A-026, @TM-050, @TM-061, @TM-063, @FU-119, @SL-118.
 */
import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { MatchAdvancementContext } from '../../../components/schedule/matchAdvancementContext';
import { useTranslation } from 'react-i18next';
import type { ForfeitAbsent, Tournament } from '../../../types/tournament';
import { ERROR_CODES } from '../../../core/match';
import { MatchCommands, MatchCommandRejectedError } from '../../../core/match/client';
import { effectiveForfeitScore, forfeitResultFor } from '../../../core/models/forfeit';
import { binnenGrenze } from '../../../core/utils/serverGrenze';
import { CLOUD_READ_TIMEOUT_MESSAGE } from '../../../core/repositories/cloudAdoption';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';
import { useActorRole } from '../../../hooks/useActorRole';
import { buildValidMatches, type ValidMatchEntry } from '../../../hooks/engineMatchModel';
import { rejectionMessageKey } from '../../../hooks/engineCommandWiringHelpers';
import { useResultEntryAck } from './useResultEntryAck';
import { reportEntryFailure } from '../../../hooks/saveFailure';

export type ForfeitPrompt =
  | {
      kind: 'mark';
      matchNumber: number;
      homeName: string;
      awayName: string;
      /** Tore der Wertung je Auswahl, „A“ = Heim fehlt, z. B. `0:2` */
      scores: Record<ForfeitAbsent, string>;
      /** Tore, die jede Seite bei „beide“ als Gegentore bekommt (Einstellung) */
      against: number;
      /** Wie viele weitere geplante Spiele das fehlende Team hat (Auswahl „abgereist“), je Seite */
      rest: { A: number; B: number };
      /** Finalrunde: was nach „beide“ festzulegen ist (`places` = Finale oder Platzierungsspiel) */
      finals?: 'advance' | 'places';
    }
  | { kind: 'revoke'; matchNumber: number };

export interface ScheduleForfeit {
  /** Nur die Turnierleitung bietet die Bedienung an (@SL-118, @HE-042). */
  allowed: boolean;
  /** `false` = nichts gespeichert (Abbruch oder Ablehnung) */
  markForfeit: (matchId: string) => Promise<boolean>;
  revokeForfeit: (matchId: string) => Promise<boolean>;
  prompt: ForfeitPrompt | null;
  /** mark: `A`, `B`, `both` (nur dieses Spiel) bzw. `A:rest`, `B:rest` (auch alle restlichen Spiele); revoke: `'yes'`; `null` = Abbruch */
  answerPrompt: (answer: string | null) => void;
}

export interface UseScheduleForfeitOptions {
  tournament: Tournament;
  showWarning: (message: string) => void;
  /** Rückmeldung nach „auch alle restlichen Spiele werten“ */
  showSuccess?: (message: string) => void;
}

export function useScheduleForfeit({ tournament, showWarning, showSuccess }: UseScheduleForfeitOptions): ScheduleForfeit {
  const { t } = useTranslation('tournament');
  const { t: tCockpit } = useTranslation('cockpit');
  const context = useMatchEngineContextOptional();
  const actor = useActorRole(tournament.id);
  const advancement = useContext(MatchAdvancementContext);
  const [prompt, setPrompt] = useState<ForfeitPrompt | null>(null);
  const resolverRef = useRef<((answer: string | null) => void) | null>(null);
  const commands = useMemo(
    () => (context ? new MatchCommands({ engine: context.engine, store: context.store, sender: context.sender, accountId: context.accountId }) : null),
    [context],
  );
  const onKoAfterSend = useCallback(() => showWarning(t('schedule.koAfterSend')), [showWarning, t]);
  const trackAck = useResultEntryAck({ context, tournament, onKoAfterSend });

  const ask = useCallback((next: ForfeitPrompt) => new Promise<string | null>((resolve) => {
    resolverRef.current?.(null);
    resolverRef.current = resolve;
    setPrompt(next);
  }), []);
  const answerPrompt = useCallback((answer: string | null) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setPrompt(null);
    resolve?.(answer);
  }, []);

  const rejectionText = useCallback((error: unknown): string => (
    error instanceof MatchCommandRejectedError && error.code === ERROR_CODES.FORBIDDEN_ACTOR
      ? t('schedule.forfeit.leadOnly')
      : tCockpit(rejectionMessageKey(error))
  ), [t, tCockpit]);

  /** Gemeinsamer Anfang: Spiel, Engine, Stand nach `catchUp`; sonst Hinweis und `null`. */
  const prepare = useCallback(async (matchId: string, lesen: 'begrenzt' | 'abwarten') => {
    const entry = buildValidMatches(tournament).find((candidate) => candidate.externalId === matchId);
    if (!entry) {
      showWarning(t('schedule.forfeit.teamsMissing'));
      return null;
    }
    if (!context || !commands) {
      showWarning(t('schedule.forfeit.unavailable'));
      return null;
    }
    if (actor !== 'leitung') {
      showWarning(t('schedule.forfeit.leadOnly'));
      return null;
    }
    await context.engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
    // Zurücknehmen wartet die Antwort ab: ein `REOPEN` trägt keinen Stand, den der Server prüfen könnte -- auch die Lese-Grenze
    // je Anfrage (`supabaseFetchConfirmed`) lässt es nicht mit altem Stand weiterlaufen. Ohne Netz scheitert das Lesen sofort.
    if (lesen === 'begrenzt') {
      await binnenGrenze(context.engine.catchUp(entry.matchId));
    } else {
      do {
        await context.engine.catchUp(entry.matchId);
      } while (context.engine.status(entry.matchId).lastError === CLOUD_READ_TIMEOUT_MESSAGE);
    }
    const state = context.engine.view(entry.matchId)?.result.state;
    if (!state) {
      showWarning(t('schedule.forfeit.unavailable'));
      return null;
    }
    return { entry, state, commands, actor };
  }, [tournament, context, commands, actor, showWarning, t]);

  /** @W2A-023: je noch nicht begonnenem Spiel des abgereisten Teams ein Eintrag; angepfiffene (@FU-119) und gespielte überspringen. */
  const forfeitRest = useCallback(async (entry: ValidMatchEntry, absent: 'A' | 'B', cmd: MatchCommands, who: 'leitung'): Promise<void> => {
    const teamId = absent === 'A' ? entry.ctx.teamAId : entry.ctx.teamBId;
    let done = 0;
    let skipped = 0;
    let failed = 0;
    const others = remainingMatchesOf(tournament, entry.matchId, teamId);
    // @FU-146: alle zugleich nachlesen -- nacheinander addierte sich die Grenze je Spiel
    await Promise.all(others.map(async (other) => {
      try {
        const engine = context?.engine;
        await engine?.ensureMatch(other.matchId, other.ctx, tournament.id);
        await binnenGrenze(Promise.resolve(engine?.catchUp(other.matchId)));
      } catch {
        // der Fehler zählt unten beim selben Spiel (dort erneut `ensureMatch`)
      }
    }));
    for (const other of others) {
      const side = other.ctx.teamAId === teamId ? 'A' : 'B';
      try {
        await context?.engine.ensureMatch(other.matchId, other.ctx, tournament.id);
        const status = context?.engine.view(other.matchId)?.result.state.status;
        if (status === 'finished' || status === 'skipped') {
          continue; // gespielte bleiben unverändert (@W2A-023)
        }
        if (status !== 'scheduled') {
          skipped += 1; // angepfiffen: nicht werten (@FU-119)
          continue;
        }
        const eventId = await cmd.forfeit(other.matchId, other.ctx, who, side, forfeitResultFor(tournament, side));
        if (eventId) {
          trackAck(eventId, other);
        }
        done += 1;
      } catch (error) {
        reportEntryFailure(tournament.id, error);
        failed += 1;
      }
    }
    if (skipped + failed > 0) {
      showWarning(t('schedule.forfeit.restPartial', { done, skipped: skipped + failed }));
    } else {
      showSuccess?.(t('schedule.forfeit.restDone', { count: done }));
    }
  }, [tournament, context, trackAck, showWarning, showSuccess, t]);

  const markForfeit = useCallback(async (matchId: string): Promise<boolean> => {
    try {
      const ready = await prepare(matchId, 'begrenzt');
      if (!ready) {
        return false;
      }
      const { entry, state } = ready;
      const restOf = (teamId: string): number => remainingMatchesOf(tournament, entry.matchId, teamId).length;
      if (state.status !== 'scheduled') {
        showWarning(t('schedule.forfeit.notScheduled')); // @FU-119: nur aus „geplant“
        return false;
      }
      const { winner, loser } = effectiveForfeitScore(tournament);
      const winnerScore = `${winner}:${loser}`;
      const game = tournament.matches.find((candidate) => candidate.id === matchId);
      const finals = game?.isFinal === true ? (game.finalType === undefined ? 'advance' as const : 'places' as const) : undefined;
      const answer = await ask({
        ...(finals === undefined ? {} : { finals }),
        kind: 'mark',
        matchNumber: entry.meta.number,
        homeName: entry.meta.homeTeam.name,
        awayName: entry.meta.awayTeam.name,
        // @SL-174: die Vorschau nennt den Sieger zuerst mit seinen Toren („<Gast> gewinnt 2:0“). Nur der Text,
        // gespeichert wird weiter `forfeitResultFor(tournament, absent)`.
        scores: {
          A: winnerScore,
          B: winnerScore,
          both: '0:0',
        },
        against: effectiveForfeitScore(tournament).winner,
        rest: { A: restOf(entry.ctx.teamAId), B: restOf(entry.ctx.teamBId) },
      });
      const [absent, scope] = (answer ?? '').split(':');
      if (absent !== 'A' && absent !== 'B' && absent !== 'both') {
        return false;
      }
      const eventId = await ready.commands.forfeit(entry.matchId, entry.ctx, ready.actor, absent, forfeitResultFor(tournament, absent));
      if (eventId) {
        trackAck(eventId, entry); // @TM-061: im K.-o. rückt der Gegner weiter
      }
      if (scope === 'rest' && absent !== 'both') {
        await forfeitRest(entry, absent, ready.commands, ready.actor);
      }
      if (absent === 'both' && finals !== undefined) {
        advancement?.open(matchId);
      }
      return true;
    } catch (error) {
      if (!reportEntryFailure(tournament.id, error)) { showWarning(rejectionText(error)); }
      return false;
    }
  }, [prepare, ask, tournament, showWarning, t, trackAck, rejectionText, forfeitRest, advancement]);

  const revokeForfeit = useCallback(async (matchId: string): Promise<boolean> => {
    try {
      const ready = await prepare(matchId, 'abwarten');
      if (!ready) {
        return false;
      }
      const { entry, state } = ready;
      const isForfeit = state.status === 'finished' && state.overrides[state.overrides.length - 1]?.kind === 'forfeit';
      if (!isForfeit) {
        showWarning(t('schedule.forfeit.notForfeit'));
        return false;
      }
      if ((await ask({ kind: 'revoke', matchNumber: entry.meta.number })) !== 'yes') {
        return false;
      }
      const eventId = await ready.commands.reopen(entry.matchId, entry.ctx, ready.actor);
      // @TM-238: ohne Konto besetzt und leert das Gerät die Folgespiele; im Konto allein der Server (@TM-166)
      if (eventId && context?.accountId === 'guest') {
        trackAck(eventId, entry);
      }
      return true;
    } catch (error) {
      if (!reportEntryFailure(tournament.id, error)) { showWarning(rejectionText(error)); }
      return false;
    }
  }, [prepare, ask, showWarning, t, rejectionText, context, trackAck, tournament.id]);

  return { allowed: actor === 'leitung', markForfeit, revokeForfeit, prompt, answerPrompt };
}

/** Weitere noch geplante Spiele des Teams (Turnierkopie: nicht gespielt, nicht abgesetzt, ohne Ergebnis), ohne das gewählte Spiel. */
function remainingMatchesOf(tournament: Tournament, exceptMatchId: string, teamId: string): ValidMatchEntry[] {
  return buildValidMatches(tournament).filter((other) => (
    other.matchId !== exceptMatchId
    && (other.ctx.teamAId === teamId || other.ctx.teamBId === teamId)
    && (other.matchStatus === undefined || other.matchStatus === 'scheduled')
    && !other.hasExistingResult
  ));
}
