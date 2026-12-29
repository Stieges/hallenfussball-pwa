/**
 * Ablauf „Weiterkommen festlegen“ (hf-pt8f, @TM-231 bis @TM-237, @TM-241, @ET-004): Wahl, Grund, Senden und was eine
 * Antwort bewirkt. Die Anzeige steht in `AdvancementDialog`. Mit Konto entscheidet der Server, ohne Konto das Gerät.
 * Kennt das Gerät beim Öffnen noch keine Festlegung (alter Stand, @TM-242), liest der Ablauf einmal frisch, bevor er schließt.
 */
import { useEffect, useRef, useState } from 'react';
import { advancementReason, type AdvancementChoice, type SetAdvancementResult } from '../../core/models/advancement';
import { useRepositories } from '../../core/contexts/RepositoryContext';
import { NetworkError } from '../../core/errors';
import { GUEST_ACCOUNT_ID } from '../../core/match/client/guestEngineEntries';
import { advancementGame, type AdvancementGame } from '../../core/services/openAdvancements';
import { binnenGrenze } from '../../core/utils/serverGrenze';
import { readAdvancementLocalState } from '../../hooks/advancementLocalState';
import { buildValidMatches } from '../../hooks/engineMatchModel';
import { withEngineResult } from '../../hooks/koSlotResolution';
import { useIsOnline } from '../../hooks/useOnlineStatus';
import type { Match, Tournament } from '../../types/tournament';
import { useMatchEngineContextOptional } from '../match-engine/useMatchEngineContext';
import { useAdvancementReady } from './useAdvancementReady';

/** So lange wartet der Dialog auf die Antwort; ein zweiter Versuch ist gefahrlos (`alreadyApplied`). */
const ANSWER_LIMIT_MS = 15_000;

type Rejection = Extract<SetAdvancementResult, { status: 'rejected' }>;

export type AdvancementMessage =
  | { kind: 'changed' | 'reasonRequired' | 'shareNotAllowed' | 'forbidden' | 'offline' | 'failed' }
  | { kind: 'teamRemoved' | 'followUpStarted'; id?: string }
  | { kind: 'decided'; choice: AdvancementChoice | undefined };

/** Nach diesen Meldungen lässt sich im Dialog nichts mehr tun. */
const CLOSING: ReadonlySet<AdvancementMessage['kind']> = new Set(['changed', 'forbidden']);

const choiceOf = (match: Match): AdvancementChoice | undefined => {
  if (match.advanceShared === true) {
    return { shared: true };
  }
  return match.advanceTeamId === undefined ? undefined : { teamId: match.advanceTeamId };
};

export interface UseAdvancementArgs {
  tournament: Tournament;
  matchId: string;
  reload: () => Promise<void>;
  onClose: () => void;
  onSaved: () => void;
  /** Nicht gespeichert, und im Dialog steht der Grund nicht mehr: anderswo anzeigen. */
  onRefused: (kind: 'changed' | 'finished' | 'failed') => void;
}

export function useAdvancement({ tournament, matchId, reload, onClose, onSaved, onRefused }: UseAdvancementArgs) {
  const context = useMatchEngineContextOptional();
  const { tournamentRepository } = useRepositories();
  const online = useIsOnline();
  const guest = context?.accountId === GUEST_ACCOUNT_ID;
  const entry = buildValidMatches(tournament).find((candidate) => candidate.externalId === matchId);
  const { loaded, waiting } = useAdvancementReady(context, tournament.id, entry, online);

  // direkt nach der Wertung bzw. nach dem Neuladen hat die Überlagerung das Spiel noch nicht: aus den Einträgen lesen
  const view = context && entry ? context.engine.view(entry.matchId) : null;
  const game: AdvancementGame | undefined = advancementGame(tournament, matchId)
    ?? (context && entry && view ? advancementGame(withEngineResult(tournament, entry, view, context.accountId), matchId) : undefined);

  const [selection, setSelection] = useState<AdvancementChoice>();
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<AdvancementMessage>();
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  // @TM-236: erwartet wird die Wahl, die der Dialog beim Öffnen GEZEIGT hat – nie ein inzwischen nachgeladener Stand
  const expected = useRef<{ choice: AdvancementChoice | undefined } | undefined>(undefined);
  if (expected.current === undefined && game !== undefined) {
    expected.current = { choice: choiceOf(game.match) };
  }

  const unread = message !== undefined;
  const refused = useRef(onRefused);
  refused.current = onRefused;

  // @TM-242: hatte der Dialog noch nie ein Spiel, ist vielleicht nur der Stand des Geräts alt – einmal frisch lesen. Mit
  // Konto auch die Spielkopie nachziehen: eine alte Kopie überdeckte sonst den frischen Stand.
  const hadGame = useRef(false);
  if (game !== undefined) {
    hadGame.current = true;
  }
  const [reread, setReread] = useState(false);
  const rereadStarted = useRef(false);
  const source = useRef({ reload, context, entry, guest });
  source.current = { reload, context, entry, guest };
  const stale = loaded && game === undefined && !hadGame.current;
  // Beim Einhängen gesetzt, nicht nur beim ersten Mal: Strict Mode hängt aus und wieder ein
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    // „schon gestartet“ statt Abbruch beim Aufräumen: in Strict Mode läuft der Effekt doppelt und soll doch ankommen
    if (!stale || rereadStarted.current) {
      return;
    }
    rereadStarted.current = true;
    const read = async (): Promise<void> => {
      const { reload: fresh, context: engineContext, entry: found, guest: withoutAccount } = source.current;
      await fresh();
      if (engineContext && found && !withoutAccount) {
        await engineContext.engine.catchUp(found.matchId);
      }
    };
    void binnenGrenze(read(), ANSWER_LIMIT_MS).catch(() => null).then((done) => {
      // wer die Seite verlassen hat, bekommt dort keine Meldung mehr
      if (done === null && mounted.current) {
        refused.current('failed');
      }
      setReread(true);
    });
  }, [stale]);

  // gibt es nichts mehr festzulegen, schließt der Dialog; eine Meldung darin ginge sonst mit ihm unter
  const gone = loaded && game === undefined && !sending && (hadGame.current || reread);
  useEffect(() => {
    if (gone) {
      if (unread) {
        refused.current('changed');
      }
      onClose();
    }
  }, [gone, unread, onClose]);

  const reject = async (answer: Rejection): Promise<void> => {
    switch (answer.code) {
      case 'DECIDED_ELSEWHERE': {
        const current: AdvancementChoice | undefined = answer.shared === true ? { shared: true }
          : answer.teamId === undefined ? undefined : { teamId: answer.teamId };
        expected.current = { choice: current };
        setSelection(undefined);
        setReason('');
        setMessage({ kind: 'decided', choice: current });
        await reload();
        break;
      }
      case 'INVALID_INPUT':
      case 'TEAM_NOT_IN_MATCH':
        setMessage({ kind: 'changed' });
        await reload();
        break;
      case 'NOT_APPLICABLE':
      case 'TOURNAMENT_FINISHED':
        // erst sagen und schließen: das Nachladen nimmt dem Dialog das Spiel bzw. das Recht
        onRefused(answer.code === 'NOT_APPLICABLE' ? 'changed' : 'finished');
        onClose();
        await reload();
        break;
      case 'REASON_REQUIRED':
        setMessage({ kind: 'reasonRequired' });
        break;
      case 'SHARE_NOT_ALLOWED':
        setSelection(undefined);
        setMessage({ kind: 'shareNotAllowed' });
        break;
      case 'TEAM_REMOVED':
        setMessage({ kind: 'teamRemoved', ...(answer.teamId === undefined ? {} : { id: answer.teamId }) });
        break;
      case 'FOLLOW_UP_STARTED':
        setSelection(undefined);
        setMessage({ kind: 'followUpStarted', ...(answer.matchId === undefined ? {} : { id: answer.matchId }) });
        await reload();
        break;
    }
  };

  const trimmed = advancementReason(reason);
  const closing = message !== undefined && CLOSING.has(message.kind);
  const startedId = game?.startedFollowUpId;
  const readOnly = startedId !== undefined;
  const selectionBlocked = selection?.teamId !== undefined && game?.blocked[selection.teamId] !== undefined;
  const offline = !guest && !online;
  const canConfirm = !sending && !waiting && !offline && !closing && !readOnly && game !== undefined
    && selection !== undefined && !selectionBlocked && trimmed !== undefined;

  const confirm = async (): Promise<void> => {
    if (sendingRef.current || !canConfirm || selection === undefined || trimmed === undefined) {
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setMessage(undefined);
    try {
      const localState = context && guest ? await readAdvancementLocalState(context, tournament, matchId) : undefined;
      const sent = tournamentRepository.setAdvancement?.(tournament.id, {
        matchId, choice: selection, reason: trimmed,
        ...(expected.current?.choice === undefined ? {} : { expected: expected.current.choice }),
        ...(localState === undefined ? {} : { localState }),
      });
      const answer = sent === undefined ? null : await binnenGrenze(sent, ANSWER_LIMIT_MS);
      if (answer === null) {
        setMessage({ kind: 'failed' });
      } else if (answer.antwort.status === 'forbidden') {
        setMessage({ kind: 'forbidden' });
      } else if (answer.antwort.status === 'rejected') {
        await reject(answer.antwort);
      } else {
        // erst frisch lesen, dann schließen: sonst schriebe ein Voll-Speichern ohne Konto den alten Stand zurück
        await reload();
        onSaved();
        onClose();
      }
    } catch (error) {
      setMessage({ kind: error instanceof NetworkError ? 'offline' : 'failed' });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return {
    game, selection, setSelection, reason, setReason, message, sending, waiting, offline, closing, readOnly, startedId, canConfirm,
    confirm: () => { void confirm(); },
  };
}
