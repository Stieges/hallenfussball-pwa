/**
 * sharedMatchCommands (PR-7, Entscheidung E, Weg a): EIN `MatchCommands` je Engine-Kontext statt einer Instanz je Hook.
 * Nur so liegen Eintrag, Anpfiff, Abpfiff und „Rückgängig“ eines Spiels in derselben Kette, und „Rückgängig“ kann auf den
 * zuletzt eingereihten Eintrag warten (@SL-260 bis @SL-262). Die Instanz hängt am Kontext-Objekt: ein neuer Kontext
 * (Kontowechsel) bekommt eine neue Instanz, wie bisher.
 */
import { MatchCommands } from '../../core/match/client';
import type { MatchEngineContextValue } from './matchEngineContextInstance';

const instances = new WeakMap<MatchEngineContextValue, MatchCommands>();

export function sharedMatchCommands(context: MatchEngineContextValue): MatchCommands {
  const known = instances.get(context);
  if (known) {
    return known;
  }
  const created = new MatchCommands({ engine: context.engine, store: context.store, sender: context.sender, accountId: context.accountId });
  instances.set(context, created);
  return created;
}
