/**
 * Änderungssignal des Monitors für den Hallen-Lautsprecher (Ebene Laufzeit: echter Takt, Spieler und Planer; Signal als
 * Doppel). Anforderung `docs/anforderungen/2026-10-15_hallenton.md`, Beschreibung „Wie der Lautsprecher das Ende kennt“:
 * @HT-003 (Abpfiff von Hand), @HT-007 (Halbzeit von Hand höchstens 1 s), @HT-008 (genau ein Ton), @HT-032 (zwei Enden, ein Ton),
 * @HT-033 Regel 2, @HT-044 (ein Signal löst nur eine Abfrage aus, nie einen Ton).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CTX_11, CTX_12, ENDE_A2, T0, anpfiff, ev, zweiterAbschnitt, ABSCHNITT_MS } from '../../../../core/hallenton/__tests__/hallentonFixtures';
import { flush, spielZeile } from './feldStandTestlage';
import { FalschesSignal, Tab } from './laufzeitTestlage';

afterEach(() => {
  vi.restoreAllMocks();
});

const bestaetigt = T0 + 340_000;
/**
 * Versatz des Starts: der Takt (1 s) fragt dann knapp vor der Bestätigung zuletzt ab. Ohne Signal käme der Ton erst nach etwa
 * 1,2 s (Gegenprobe), nur mit Signal liegt er unter 1 s. Dieser Test ist auf der Ebene Laufzeit der maßgebliche für „höchstens
 * 1 s mit Signal“; `laufzeit.szenarien.test.ts` bleibt der für Art und Zahl der Töne.
 */
const VERSATZ_TAKT_MS = 300;
const halbzeit = ev('SECTION_END', bestaetigt, 1, 340_000);

async function tabMitEchtemFeldStand(signal: FalschesSignal | undefined, start: number, log = anpfiff()): Promise<Tab> {
  const tab = new Tab({ start, feldStand: 'echt', signal });
  tab.lage?.setzeSpiel(CTX_11.matchId, { match_status: 'running' });
  tab.lage?.sende(CTX_11, log);
  await tab.starte();
  return tab;
}

describe('@HT-007 Laufzeit mit Signal: Halbzeit von Hand, höchstens 1 Sekunde bis zum Ton', () => {
  it('@HT-007 mit Signal: Bestätigung 300 ms nach der letzten Takt-Abfrage → ein Halbzeit-Ton höchstens 1 s danach, bei 6:00 kein weiterer', async () => {
    const signal = new FalschesSignal();
    const tab = await tabMitEchtemFeldStand(signal, T0 + 330_000 - VERSATZ_TAKT_MS);
    await tab.vor(11_000, [{ um: bestaetigt, tu: () => { tab.lage?.sende(CTX_11, [halbzeit]); signal.sende(); } }]);
    await tab.vor(10_000);
    const toene = tab.toene();
    expect(toene.map((t) => t.art)).toEqual(['halbzeit']);
    expect(toene[0].at - bestaetigt).toBeGreaterThanOrEqual(0);
    expect(toene[0].at - bestaetigt).toBeLessThanOrEqual(1000);
  });

  it('@HT-007 das Signal wirkt sofort: die Abfrage läuft im selben Augenblick, nicht erst im nächsten Sekundentakt', async () => {
    const signal = new FalschesSignal();
    const tab = await tabMitEchtemFeldStand(signal, T0 + 330_000);
    await tab.vor(500);
    const vorher = tab.lage?.sb.abfragenAuf('match_events').length ?? 0;
    signal.sende();
    await flush();
    expect(tab.lage?.sb.abfragenAuf('match_events').length).toBe(vorher + 1);
  });

  it('@HT-007 ohne Signal bleibt es beim Takt: höchstens 1 s Abstand der Abfragen bei angepfiffenem Spiel', async () => {
    const tab = await tabMitEchtemFeldStand(new FalschesSignal(), T0 + 330_000);
    const vorher = tab.lage?.sb.abfragenAuf('match_events').length ?? 0;
    await tab.vor(5000);
    expect((tab.lage?.sb.abfragenAuf('match_events').length ?? 0) - vorher).toBeGreaterThanOrEqual(4);
  });
});

describe('@HT-003 Laufzeit mit Signal: Abpfiff von Hand', () => {
  it('@HT-003 Zeile 2 „von Hand abpfeift“ mit Signal (Takt allein bräuchte über 1 s) → genau ein Abpfiff-Ton höchstens 1 s nach dem Ende', async () => {
    const signal = new FalschesSignal();
    const handEnde = ENDE_A2 - 100_000;
    const tab = await tabMitEchtemFeldStand(signal, handEnde - 10_000 - VERSATZ_TAKT_MS, zweiterAbschnitt());
    await tab.vor(12_000, [{ um: handEnde, tu: () => { tab.lage?.sende(CTX_11, [ev('MATCH_END', handEnde, 2, 2 * ABSCHNITT_MS - 100_000)]); signal.sende(); } }]);
    const toene = tab.toene();
    expect(toene.map((t) => t.art)).toEqual(['abpfiff']);
    expect(toene[0].at - handEnde).toBeLessThanOrEqual(1000);
  });
});

describe('@HT-008 / @HT-032 Laufzeit: Signale erzeugen keinen zweiten Ton', () => {
  it('@HT-008 viele Signale vor, bei und nach dem Ende → genau ein Abpfiff-Ton', async () => {
    const signal = new FalschesSignal();
    const tab = await tabMitEchtemFeldStand(signal, ENDE_A2 - 12_000, zweiterAbschnitt());
    const alle = Array.from({ length: 60 }, (_, i) => ({ um: ENDE_A2 - 6000 + i * 200, tu: () => { signal.sende(); signal.sende(); } }));
    await tab.vor(20_000, alle);
    expect(tab.toene().map((t) => t.art)).toEqual(['abpfiff']);
  });

  it('@HT-032 zwei Enden von Hand auf zwei Feldern 500 ms nacheinander, je ein Signal → am Rechner ein Ton', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: ENDE_A2 - 100_000 - 10_000, felder: [1, 2], feldStand: 'echt', signal });
    const lage = tab.lage;
    if (lage === null) {
      throw new Error('Testlage ohne echten Feldstand');
    }
    lage.sb.tabellen.matches = [spielZeile(CTX_11, 1, 11, '14:12:00'), spielZeile(CTX_12, 2, 12, '14:12:00')];
    lage.setzeSpiel(CTX_11.matchId, { match_status: 'running' });
    lage.setzeSpiel(CTX_12.matchId, { match_status: 'running' });
    lage.sende(CTX_11, zweiterAbschnitt());
    lage.sende(CTX_12, zweiterAbschnitt());
    await tab.starte();
    const ende = ENDE_A2 - 100_000;
    await tab.vor(14_000, [
      { um: ende, tu: () => { lage.sende(CTX_11, [ev('MATCH_END', ende, 2, 2 * ABSCHNITT_MS - 100_000)]); signal.sende(); } },
      { um: ende + 500, tu: () => { lage.sende(CTX_12, [ev('MATCH_END', ende + 500, 2, 2 * ABSCHNITT_MS - 100_000)]); signal.sende(); } },
    ]);
    expect(tab.toene().map((t) => t.art)).toEqual(['abpfiff']);
  });
});

describe('@HT-044 Laufzeit: ein Signal löst nur eine Abfrage aus, nie einen Ton', () => {
  it('@HT-044 Signale mitten im Spiel ohne Änderung am Server → kein Ton, der Stand bleibt', async () => {
    const signal = new FalschesSignal();
    const tab = await tabMitEchtemFeldStand(signal, T0 + 60_000);
    await tab.vor(20_000, Array.from({ length: 40 }, (_, i) => ({ um: T0 + 61_000 + i * 400, tu: () => signal.sende() })));
    expect(tab.toene()).toEqual([]);
    expect(tab.lage?.stand()?.state.status).toBe('running');
  });

  it('@HT-044 die Abfrage nach dem Signal geht an den Feldstand (kein Ton ohne Stand am Server)', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    await tab.starte();
    signal.sende();
    expect(tab.ffs.sofort).toBe(1);
    expect(tab.toene()).toEqual([]);
  });

  it('Bauvorgabe (laufzeitTakt.ts): ein Signal startet keine zweite Runde, solange eine Abfrage hängt', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    tab.ffs.haengt = true;
    await tab.starte();
    await tab.vor(300);
    const vorher = tab.ffs.aufrufe;
    for (let i = 0; i < 20; i += 1) {
      signal.sende();
    }
    expect(tab.ffs.aufrufe).toBe(vorher);
    tab.ffs.loesen();
  });
});

describe('Änderungssignal Laufzeit: Anmelden und Abmelden (Beschreibung „Wie der Lautsprecher das Ende kennt“)', () => {
  it('ein wartender (nicht aktivierter) Tab hört nicht auf das Signal und fragt nichts ab', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    await tab.starte({ aktivieren: false });
    expect(signal.angemeldet).toBe(0);
    signal.sende();
    expect(tab.ffs.aufrufe).toBe(0);
  });

  it('ein tönender Tab hört genau einmal auf das Signal seines Turniers', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    await tab.starte();
    expect(signal.angemeldet).toBe(1);
  });

  it('Ausschalten meldet das Signal ab: danach kein Abruf mehr', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    await tab.starte();
    await tab.vor(500);
    tab.laufzeit.stop();
    expect(signal.angemeldet).toBe(0);
    const vorher = tab.ffs.aufrufe;
    signal.sende();
    expect(tab.ffs.aufrufe).toBe(vorher);
    expect(tab.ffs.sofort).toBe(0);
  });

  it('Turnierende schaltet still ab und meldet das Signal ab', async () => {
    const signal = new FalschesSignal();
    const tab = new Tab({ start: T0 + 60_000, signal });
    await tab.starte();
    expect(signal.angemeldet).toBe(1);
    tab.ffs.verf = 'turnierBeendet';
    await tab.vor(1000);
    expect(tab.laufzeit.getSnapshot().rolle).toBe('still');
    expect(signal.angemeldet).toBe(0);
  });

  it('ohne Signalquelle (Gast, Offline-Build) läuft der Takt unverändert', async () => {
    const tab = new Tab({ start: T0 + 60_000 });
    await tab.starte();
    const vorher = tab.ffs.aufrufe;
    await tab.vor(1000);
    expect(tab.ffs.aufrufe).toBeGreaterThan(vorher);
  });
});
