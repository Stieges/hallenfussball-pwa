/**
 * Bündel B11 (Beads hf-xos.11): @TM-067 „Nicht mehr spielbare Spiele werden als ‚nicht ausgetragen‘ beendet“ und
 * @TM-068 „Ohne Grund wird kein Spiel als ‚nicht ausgetragen‘ beendet“ (Record `2026-10-01_turniermodi`).
 * Aus dem Gherkin abgeleitet. Der Befehl heißt im Code `skip` (Status `skipped`); die Phase „Finalrunde abgeschlossen“
 * und die Anzeige „nicht ausgetragen“ prüfen `GroupCompletionService.tm067.test.ts` und `ScheduleDisplay.tm067.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import { reduceMatch, type EngineEvent } from '../../';
import { cacheColumns } from '../cacheColumns';
import { MatchCommandRejectedError } from '../MatchCommands';
import { B07_CTX, KICKOFF_AT, kickoff, makeHarness } from './commandHarness';

const ID = B07_CTX.matchId;
const GRUND = 'Hallenzeit abgelaufen';

const stateOf = (log: EngineEvent[]) => reduceMatch(log, B07_CTX).state;

describe('@TM-067 Finale und Spiel um Platz 3 mit Grund als „nicht ausgetragen“ beenden', () => {
  it.each(['Finale', 'Spiel um Platz 3'])('@TM-067 %s (nicht angepfiffen): Eintrag SKIP mit Grund „Hallenzeit abgelaufen“, Zeile „übersprungen“ mit Grund, ohne Ergebnis', async () => {
    const h = makeHarness([], KICKOFF_AT);
    await h.commands.skip(ID, B07_CTX, 'leitung', GRUND);

    expect(h.stored.map((event) => event.type)).toEqual(['SKIP']);
    expect(h.stored[0].payload).toEqual({ reason: GRUND });
    const state = stateOf(h.log);
    expect(state.status).toBe('skipped');
    // gespeicherte Zeile: Status „übersprungen“ mit Grund, kein Ergebnis
    expect(cacheColumns(state, B07_CTX)).toMatchObject({
      match_status: 'skipped', skipped_reason: GRUND, score_a: null, score_b: null, started: false,
    });
  });

  it('@TM-067 Gegenbeispiel: ein laufendes Spiel wird nicht „nicht ausgetragen“ beendet, nichts wird gespeichert', async () => {
    const laeuft = makeHarness([kickoff()], KICKOFF_AT + 1000);
    const error: unknown = await laeuft.commands.skip(ID, B07_CTX, 'leitung', GRUND).then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(MatchCommandRejectedError);
    expect(laeuft.stored).toHaveLength(0);
  });
});

describe('@TM-068 Ohne Grund wird kein Spiel als „nicht ausgetragen“ beendet', () => {
  // Offen: `skipSpec(reason?)` und die Serverprüfung (`v_payload ? 'reason'` nur auf Typ string) lassen den Grund weg;
  // eine Bedienung, die den Grund verlangt, gibt es nicht (nur `useMatchSkip`, ohne Einstieg in der Oberfläche).
  it.fails.each([undefined, ''])('@TM-068 C-NICHT-AUSGETRAGEN-OHNE-GRUND Grund %j: die App verlangt einen Grund, das Finale bleibt offen', async (grund) => {
    const h = makeHarness([], KICKOFF_AT);
    const error: unknown = await h.commands.skip(ID, B07_CTX, 'leitung', grund).then(() => null, (caught: unknown) => caught);

    expect(error).toBeInstanceOf(MatchCommandRejectedError);
    expect(h.stored).toHaveLength(0);
    expect(stateOf(h.log).status).toBe('scheduled');
  });
});
