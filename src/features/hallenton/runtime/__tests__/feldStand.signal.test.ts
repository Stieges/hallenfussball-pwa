/**
 * Änderungssignal des Monitors für den Hallen-Lautsprecher (Ebene Logik: Feldstand mit Supabase-Doppel). Anforderung
 * `docs/anforderungen/2026-10-15_hallenton.md`, Beschreibung „Wie der Lautsprecher das Ende kennt“ (Ergänzung 14.12.):
 * bei jedem Signal sofort nachfragen, ohne Signal weiter jede Sekunde (angepfiffenes Spiel) bzw. alle 5 s. Szenarien @HT-007
 * (Halbzeit von Hand, höchstens 1 s), @HT-003 (Abpfiff von Hand), @HT-008 (genau ein Ton), @HT-033 Regel 2 (nur der Stand am
 * Server), @HT-044 (ein Signal löst nur eine Abfrage aus). Spiel 11 auf Feld 1, 2 × 6 min (Kern-Fixtures).
 */
import { describe, expect, it } from 'vitest';
import { ABSCHNITT_MS, CTX_11, ENDE_A2, T0, anpfiff, ev, zweiterAbschnitt } from '../../../../core/hallenton/__tests__/hallentonFixtures';
import { Lage, flush } from './feldStandTestlage';

const bestaetigt = T0 + 340_000;
const halbzeit = ev('SECTION_END', bestaetigt, 1, 340_000);

async function lageMitLaufendemSpiel(start = T0 + 330_000): Promise<Lage> {
  const lage = new Lage({ start });
  lage.setzeSpiel(CTX_11.matchId, { match_status: 'running' });
  lage.sende(CTX_11, anpfiff());
  await lage.runde();
  return lage;
}

const sammelabfragen = (lage: Lage): number => lage.sb.abfragenAuf('match_events').length;

describe('@HT-007 Logik: ein Signal löst die Abfrage vor dem nächsten Takt aus', () => {
  it('@HT-007 Halbzeit von Hand, Signal 300 ms nach der letzten Abfrage → der Stand kennt das Ende sofort, ohne die 1 s abzuwarten', async () => {
    const lage = await lageMitLaufendemSpiel(bestaetigt - 300);
    lage.vor(300);
    lage.sende(CTX_11, [halbzeit]);
    const vorher = sammelabfragen(lage);
    await lage.runde(); // ohne Signal: noch keine 1 s seit der letzten Abfrage
    expect(sammelabfragen(lage)).toBe(vorher);
    lage.fs.sofortAbfragen();
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(vorher + 1);
    expect(lage.stand()?.state.status).toBe('section_break');
    expect(lage.stand()?.state.breakStartedAt).toBe(bestaetigt);
  });

  it('@HT-003 Abpfiff von Hand: dasselbe für das Spielende, der Stand ist nach dem Signal „beendet“', async () => {
    const lage = new Lage({ start: ENDE_A2 - 120_000 });
    lage.setzeSpiel(CTX_11.matchId, { match_status: 'running' });
    lage.sende(CTX_11, zweiterAbschnitt());
    await lage.runde();
    lage.vor(300);
    lage.sende(CTX_11, [ev('MATCH_END', lage.uhr.jetzt(), 2, 2 * ABSCHNITT_MS - 120_000)]);
    lage.fs.sofortAbfragen();
    await lage.runde();
    expect(lage.stand()?.state.status).toBe('finished');
  });
});

describe('@HT-007 Logik: Drosselung bei vielen Signalen und Rückfall-Takt', () => {
  it('@HT-007 viele Signale im selben Augenblick → höchstens eine Abfrage, die nächste frühestens 250 ms später', async () => {
    const lage = await lageMitLaufendemSpiel();
    lage.vor(300);
    lage.fs.sofortAbfragen();
    await lage.runde();
    const nachErster = sammelabfragen(lage);
    for (let i = 0; i < 50; i += 1) {
      lage.fs.sofortAbfragen();
    }
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(nachErster);
    lage.vor(100);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(nachErster);
    lage.vor(150);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(nachErster + 1);
    lage.vor(250);
    await lage.runde(); // das Signal war verbraucht: ohne neues Signal gilt wieder der Takt
    expect(sammelabfragen(lage)).toBe(nachErster + 1);
  });

  it('@HT-007 ohne Signal bleibt der Takt: angepfiffenes Spiel jede Sekunde, nicht früher', async () => {
    const lage = await lageMitLaufendemSpiel();
    const vorher = sammelabfragen(lage);
    lage.vor(999);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(vorher);
    lage.vor(1);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(vorher + 1);
  });
});

describe('@HT-044 Logik: ein Signal ist nur ein Anstoß, nie ein Stand', () => {
  it('@HT-044 Signal ohne Änderung am Server → Stand, bekanntSeit und Spielstatus bleiben, nur die Antwort ist frisch', async () => {
    const lage = await lageMitLaufendemSpiel();
    lage.vor(400);
    const vorher = lage.stand();
    lage.fs.sofortAbfragen();
    await lage.runde();
    const nachher = lage.stand();
    expect(nachher?.state).toEqual(vorher?.state);
    expect(nachher?.bekanntSeit).toBe(vorher?.bekanntSeit);
    expect(nachher?.antwortAlterMs).toBe(0);
  });

  it('@HT-033 Regel 2: scheitert die Abfrage nach dem Signal, bleibt die Antwort alt (das Signal macht sie nicht frisch)', async () => {
    const lage = await lageMitLaufendemSpiel();
    lage.vor(400);
    lage.sb.tabellenFehler.add('match_events');
    lage.fs.sofortAbfragen();
    await lage.runde();
    expect(lage.stand()?.antwortAlterMs).toBe(400);
  });

  it('@HT-044 kein Spiel auf dem Feld → ein Signal fragt nichts ab', async () => {
    const lage = new Lage({ start: T0 + 330_000, spiele: [] });
    await lage.runde();
    lage.vor(300);
    const vorher = sammelabfragen(lage);
    lage.fs.sofortAbfragen();
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(vorher);
  });
});

describe('@HT-007 Logik: ein Signal während einer laufenden Abfrage bleibt vorgemerkt', () => {
  /** Die Abfrage der Ereignisse hängt (Antwort = Stand zu ihrem Beginn); währenddessen endet die Halbzeit am Server. */
  async function laufendeAbfrage(mitSignalWaehrenddessen: boolean) {
    const lage = await lageMitLaufendemSpiel(bestaetigt - 1000);
    lage.vor(1000); // der Takt ist fällig
    let freigeben = (): void => undefined;
    lage.sb.tore.set('match_events', new Promise<void>((resolve) => { freigeben = resolve; }));
    const lauf = lage.fs.aktualisieren(lage.uhr.jetzt());
    await flush();
    const unterwegs = sammelabfragen(lage);
    lage.sende(CTX_11, [halbzeit]); // nach dem Beginn der Abfrage: ihre Antwort kennt das Ende nicht
    if (mitSignalWaehrenddessen) {
      lage.fs.sofortAbfragen();
    }
    lage.sb.tore.delete('match_events');
    freigeben();
    await lauf;
    return { lage, unterwegs };
  }

  it('@HT-007 Signal während der Abfrage → 250 ms nach ihrem Beginn folgt die nächste Abfrage und kennt das Ende, nicht erst nach 1 s', async () => {
    const { lage, unterwegs } = await laufendeAbfrage(true);
    expect(lage.stand()?.state.status).toBe('running'); // die Antwort der laufenden Abfrage kannte das Ende nicht
    lage.vor(250);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(unterwegs + 1);
    expect(lage.stand()?.state.status).toBe('section_break');
  });

  it('@HT-007 Gegenbeispiel: ohne Signal während der Abfrage folgt nach 250 ms keine Abfrage, das Ende kommt erst mit dem Takt', async () => {
    const { lage, unterwegs } = await laufendeAbfrage(false);
    lage.vor(250);
    await lage.runde();
    expect(sammelabfragen(lage)).toBe(unterwegs);
    expect(lage.stand()?.state.status).toBe('running');
    lage.vor(750);
    await lage.runde();
    expect(lage.stand()?.state.status).toBe('section_break');
  });
});
