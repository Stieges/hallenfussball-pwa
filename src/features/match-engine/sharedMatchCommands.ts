/**
 * sharedMatchCommands (PR-7, Entscheidung E, Weg a): EIN `MatchCommands` je Engine-Kontext statt einer Instanz je Hook.
 * Nur so liegen Eintrag, Anpfiff, Abpfiff und „Rückgängig“ eines Spiels in derselben Kette, und „Rückgängig“ kann auf den
 * zuletzt eingereihten Eintrag warten (@SL-260 bis @SL-262). Die Instanz hängt am Kontext-Objekt: ein neuer Kontext
 * (Kontowechsel) bekommt eine neue Instanz, wie bisher.
 * @TM-017 ohne Konto: Diese Instanz ist der Weg des Cockpits. Ein Spielende (auch Fortsetzen oder Änderung danach) wird
 * wie beim Direkteintrag für das Weiterrücken vorgemerkt (`useKoResolutionAfterAck`). Mit Konto besetzt der Server.
 */
import { MatchCommands } from '../../core/match/client';
import { GUEST_ACCOUNT_ID } from '../../core/match/client/guestEngineEntries';
import { enqueueKo } from '../../hooks/koResolutionQueue';
import type { MatchEngineContextValue } from './matchEngineContextInstance';

const instances = new WeakMap<MatchEngineContextValue, MatchCommands>();

export function sharedMatchCommands(context: MatchEngineContextValue): MatchCommands {
  const known = instances.get(context);
  if (known) {
    return known;
  }
  const remember = (matchId: string, eventId: string): void => {
    const tournamentId = context.engine.tournamentOf(matchId);
    if (tournamentId !== undefined) {
      enqueueKo(context.accountId, tournamentId, { eventId, matchId });
    }
  };
  const created = new MatchCommands({
    engine: context.engine, store: context.store, sender: context.sender, accountId: context.accountId,
    ...(context.accountId === GUEST_ACCOUNT_ID ? { onResultTouched: remember } : {}),
  });
  instances.set(context, created);
  return created;
}
