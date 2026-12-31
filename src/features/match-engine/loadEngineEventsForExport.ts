/**
 * loadEngineEventsForExport (C3b-2 F3b2, M8/U1): EIN Lauf beim Klick auf "Exportieren" --
 * `ensureMatch` fuer alle Spiele, Sammelabfrage (W3), `markEngineMatches`, `catchUpLoaded`, dann
 * framework-frei die nicht zurueckgenommenen Ereignisse lesen (`computeLiveMatches` ->
 * `toLiveMatchView`). KEIN Dauer-Abo -- ersetzt `useEngineEventsById.ts` (zweite
 * `useEngineMatches`-Instanz, die bei jedem Oeffnen der Exporte ein eigenes Abo anstiess, s.
 * Review M8). Ein Export-Klick vor dem Laden lieferte dort still ohne Engine-Ereignisse; dieser
 * Lauf wird stattdessen VOM Export-Klick selbst ausgeloest und wartet, bis er fertig ist.
 *
 * Fehlerpolitik (U1, Kickoff; Ruling PC31):
 * - Gast-Konto (`accountId === 'guest'`, wie `MatchEngine.runCatchUp`): KEINE Sammelabfrage, kein
 *   catch-up -- ein Gast hat keine Server-Ereignisse, der Export laeuft rein lokal (auch offline).
 * - Angemeldet: JEDER Fehler im Lauf bricht den Export ab, kein stiller Teil-Export. Das gilt auch
 *   fuer ein gescheitertes catch-up: `engine.catchUpLoaded()` verschluckt Fehler (setzt nur
 *   `engine.status(matchId).lastError`), deshalb wird danach `lastError` der in diesem Lauf
 *   nachgeladenen Spiele geprueft und als Fehler geworfen. Der Aufrufer (Exports/index.tsx) faengt ihn ueber den
 *   bestehenden `exportError`-Pfad.
 */
import type { Tournament, RuntimeMatchEvent } from '../../types/tournament';
import type { LiveMatch } from '../../core/models/LiveMatch';
import type { MatchEngineContextValue } from './matchEngineContextInstance';
import { buildValidMatches, computeLiveMatches, type ValidMatchEntry } from '../../hooks/engineMatchModel';
import { fetchEngineMatchIds, type EngineMatchIdsQueryClient } from './fetchEngineMatchIds';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { goalFactsFor, type MatchGoalFacts } from '../../core/match';
import type { EngineEventsById } from '../../utils/calculations';

/** Gleiche Prüfung wie `useEngineMatches.ts` -- Nicht-UUID-Spiel-IDs können serverseitig keine
 * Engine-Ereignisse haben (die FK-Spalte ist `uuid`), eine ungueltige Eingabe wuerde die ganze
 * Sammelabfrage zum Scheitern bringen. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(matchId: string): boolean {
  return UUID_PATTERN.test(matchId);
}

/**
 * Nachlade-Schritt des Laufs (auch für die Sicherung, `Exports/backup/collectBackup.ts`, @TE-005): markiert die Server-
 * Spiele, lädt nach und wirft, wenn eines der nachgeladenen Spiele einen Fehler meldet. Die Spiele müssen vorher per
 * `ensureMatch` geladen sein. Der geworfene Fehler trägt den ursprünglichen als `cause` (@TE-013). Mit `onProgress` wird
 * jedes Spiel einzeln nachgeladen und jedes fertige gemeldet.
 */
export async function catchUpExportMatches(
  { engine }: MatchEngineContextValue,
  validMatches: readonly ValidMatchEntry[],
  engineMatchIds: ReadonlySet<string>,
  onProgress?: () => void,
): Promise<void> {
  // Genau die Spiele, die `catchUpLoaded` in DIESEM Lauf nachlaedt (`MatchEngine.qualifiesForCatchUp`):
  // vom Server gemeldet (`engineMatchIds`) ODER lokal schon Ereignisse (`view.log.length > 0` ist
  // gleichbedeutend mit "pending/acked/confirmed nicht leer"). Die Menge wird VOR dem Nachladen
  // bestimmt, denn das Nachladen kann lokale Ereignisse erst erzeugen. Ein alter, tolerierter
  // `lastError` eines nicht nachgeladenen Spiels (z. B. `useEngineMatchReadiness`) bleibt ohne Wirkung.
  const caughtUpIds = validMatches
    .map((entry) => entry.matchId)
    .filter((matchId) => engineMatchIds.has(matchId) || (engine.view(matchId)?.log.length ?? 0) > 0);
  engine.markEngineMatches(engineMatchIds);
  if (onProgress) {
    await Promise.all(caughtUpIds.map((matchId) => engine.catchUp(matchId).then(onProgress)));
  } else {
    await engine.catchUpLoaded();
  }
  for (const matchId of caughtUpIds) {
    const { lastError } = engine.status(matchId);
    if (lastError !== null) {
      throw new Error(`Nachladen der Spielereignisse fehlgeschlagen (Spiel ${matchId}): ${lastError}`, { cause: engine.lastErrorCause(matchId) });
    }
  }
}

export async function loadEngineEventsForExport(
  tournament: Tournament,
  context: MatchEngineContextValue,
): Promise<EngineEventsById> {
  const { engine } = context;
  const validMatches = buildValidMatches(tournament);

  for (const entry of validMatches) {
    await engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
  }

  let engineMatchIds = new Set<string>();
  const isGuest = context.accountId === 'guest';
  if (!isGuest && isSupabaseConfigured && supabase) {
    const client: unknown = supabase;
    engineMatchIds = await fetchEngineMatchIds(
      client as EngineMatchIdsQueryClient,
      validMatches.map((entry) => entry.matchId).filter(isUuid),
    );
    await catchUpExportMatches(context, validMatches, engineMatchIds);
  }

  const noLocalLiveMatches = new Map<string, LiveMatch>();
  const liveMatches = computeLiveMatches(context, validMatches, engineMatchIds, tournament, noLocalLiveMatches);

  // Auch Spiele ohne Ereignisse (Direkteintrag): ihre fehlenden Tore zählen „ohne Nummer“ (@ET-065).
  const events = new Map<string, RuntimeMatchEvent[]>();
  const goalFacts = new Map<string, MatchGoalFacts>();
  for (const entry of validMatches) {
    const match = liveMatches.get(entry.externalId);
    const view = engine.view(entry.matchId);
    if (match === undefined || view === null) {
      continue;
    }
    events.set(entry.externalId, match.events);
    goalFacts.set(entry.externalId, goalFactsFor(view.result.state, entry.ctx));
  }
  return Object.assign(events, { goalFacts });
}
