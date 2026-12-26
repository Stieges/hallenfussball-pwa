/**
 * Abfrage kurz vor einem Ende (@HT-062): Spielplan alle 2 s nur in den letzten 15 s bei laufender Uhr, sonst alle 10 s. Die
 * Ereignisse warten dabei nicht auf den Spielplan (@HT-003: ein langsames Netz verschiebt ihre Abfrage nicht).
 */
import { describe, expect, it } from 'vitest';
import { ABSCHNITT_MS, CTX_11, ENDE_A2, T0, ev, zweiterAbschnitt } from '../../../../core/hallenton/__tests__/hallentonFixtures';
import { Lage, flush, probe, spielZeile } from './feldStandTestlage';

function lage(start: number): Lage {
  const l = new Lage({
    start, spiele: [spielZeile(CTX_11, 1, 9, '14:00:00', { match_status: 'running', actual_start: new Date(T0).toISOString() })],
  });
  l.sende(CTX_11, zweiterAbschnitt(T0));
  return l;
}

const planLesungen = (l: Lage): number => l.sb.abfragenAuf('matches').length;

/** Lesungen des Spielplans in `dauer` ms, nach 3 s Einschwingen. */
async function lesungen(l: Lage, dauer: number): Promise<number> {
  const von = l.uhr.jetzt();
  await probe(l, von + 3000);
  const vorher = planLesungen(l);
  await probe(l, von + 3000 + dauer);
  return planLesungen(l) - vorher;
}

describe('@HT-062 wie oft der Spielplan gelesen wird', () => {
  it('@HT-062 laufende Uhr in den letzten 15 s → alle 2 s', async () => {
    expect(await lesungen(lage(ENDE_A2 - 14_000), 10_000)).toBeGreaterThanOrEqual(4);
  });

  it('@HT-062 angehaltene Uhr 10 s vor Schluss → wieder alle 10 s', async () => {
    const l = lage(ENDE_A2 - 9000);
    l.sende(CTX_11, [ev('PAUSE', ENDE_A2 - 10_000, 2, 2 * ABSCHNITT_MS - 10_000)]);
    expect(await lesungen(l, 60_000)).toBeLessThanOrEqual(7);
  });

  it('@HT-062 Zeit abgelaufen, nie beendet → wieder alle 10 s', async () => {
    expect(await lesungen(lage(ENDE_A2 + 1000), 60_000)).toBeLessThanOrEqual(7);
  });
});

describe('@HT-003 langsamer Spielplan kurz vor dem Ende', () => {
  it('@HT-003 die Antwort des Spielplans steht aus → die Ereignisse werden weiter jede Sekunde gelesen', async () => {
    const l = lage(ENDE_A2 - 12_000);
    await l.runde();
    l.stand();
    l.sb.tore.set('matches', new Promise<void>(() => undefined));
    const vorher = l.sb.abfragenAuf('match_events').length;
    for (let i = 0; i < 12; i += 1) {
      l.vor(250);
      void l.fs.aktualisieren(l.uhr.jetzt(), 1000);
      await flush();
      l.stand();
    }
    expect(l.sb.abfragenAuf('match_events').length - vorher).toBeGreaterThanOrEqual(2);
  });
});
