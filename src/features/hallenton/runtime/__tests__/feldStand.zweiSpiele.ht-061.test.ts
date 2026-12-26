/**
 * Zwei angepfiffene Spiele auf einem Feld (Fahrplan A10): @HT-061, @HT-062 aus `docs/anforderungen/2026-10-15_hallenton.md`
 * (Gherkin-Wortlaut), dazu die Regel „Zwei angepfiffene Spiele auf einem Feld“ (folgt dem zuletzt angepfiffenen, wie das
 * Cockpit, @SL-264/@SL-276). Spiel 9 (Engine `CTX_11`) wurde nicht abgepfiffen, Tom hat danach Spiel 11 (`CTX_12`) angepfiffen.
 * Anpfiff laut Server: Spalte `matches.actual_start`. Echter Feldstand und Planer; der Ton selbst an echter Laufzeit.
 */
import { describe, expect, it } from 'vitest';
import {
  ABSCHNITT_MS, CTX_11, CTX_12, CTX_HF, ENDE_A2, T0, anpfiff, ev, zweiterAbschnitt,
} from '../../../../core/hallenton/__tests__/hallentonFixtures';
import { erzeugeFeldWahl, planSpielAus } from '../feldStandSpiele';
import { Lage, probe, spielZeile, type ProbeSchritt } from './feldStandTestlage';
import { Tab } from './laufzeitTestlage';

const iso = (ms: number): string => new Date(ms).toISOString();
const laeuft = (angepfiffenUm: number) => ({ match_status: 'running', actual_start: iso(angepfiffenUm) });
const beendet = (angepfiffenUm: number) => ({ match_status: 'finished', actual_start: iso(angepfiffenUm), score_a: 0, score_b: 0 });
const geplant = { match_status: 'scheduled', actual_start: null };

/** Spiel 9 läuft im zweiten Abschnitt ab `T0` und endet bei `ENDE_A2`. */
const spiel9 = (extra: Record<string, unknown> = laeuft(T0), start = '14:00:00') => spielZeile(CTX_11, 1, 9, start, extra);
const spiel11 = (extra: Record<string, unknown>, start = '14:12:00') => spielZeile(CTX_12, 1, 11, start, extra);
const spiel12 = () => spielZeile(CTX_HF, 1, 12, '14:24:00', geplant);

const VON = ENDE_A2 - 20_000;
const BIS = ENDE_A2 + 6000;

/** Spiel 11 wurde so spät angepfiffen, dass sein erster Abschnitt nach dem Ende von Spiel 9 abläuft. */
const SPAET = T0 + 10 * 60_000;
/** Spiel 11 läuft im zweiten Abschnitt und läuft bei `ENDE_A2` ab; Spiel 9 ist länger offen. */
const FRUEHER_9 = T0 - 20 * 60_000;

const spielDerToene = (gespielt: { schluessel: readonly string[] }[]): string[] => gespielt.map((t) => t.schluessel[0].split('|')[0]);

function lage(spiele: Record<string, unknown>[], start = VON): Lage {
  return new Lage({ start, spiele });
}

describe('@HT-061 Bei zwei angepfiffenen Spielen auf einem Feld folgt der Hallenton dem zuletzt angepfiffenen', () => {
  it('@HT-061 die Zeit von Spiel 11 läuft ab → in der Halle einmal der Abpfiff-Ton, für Spiel 11', async () => {
    const l = lage([spiel9(laeuft(FRUEHER_9)), spiel11(laeuft(T0))]);
    l.sende(CTX_11, zweiterAbschnitt(FRUEHER_9));
    l.sende(CTX_12, zweiterAbschnitt(T0));
    const { gespielt } = await probe(l, BIS);
    expect(gespielt.map((t) => t.art)).toEqual(['abpfiff']);
    expect(spielDerToene(gespielt)).toEqual([CTX_12.matchId]);
  });

  it('@HT-061 Gegenfall Reihenfolge: Spiel 11 steht im Plan vor Spiel 9, wurde aber später angepfiffen → Spiel 11 gilt', async () => {
    const l = lage([spiel9(laeuft(FRUEHER_9), '14:12:00'), spiel11(laeuft(T0), '14:00:00')]);
    l.sende(CTX_11, zweiterAbschnitt(FRUEHER_9));
    l.sende(CTX_12, zweiterAbschnitt(T0));
    const { gespielt } = await probe(l, BIS);
    expect(spielDerToene(gespielt)).toEqual([CTX_12.matchId]);
  });
});

describe('@HT-062 Das ältere offene Spiel tönt nicht in das laufende Spiel hinein', () => {
  const beide = (): Lage => {
    const l = lage([spiel9(), spiel11(laeuft(SPAET))]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    l.sende(CTX_12, anpfiff(SPAET));
    return l;
  };

  it('@HT-062 die Zeit von Spiel 9 abläuft → in der Halle kein Ton', async () => {
    const { gespielt } = await probe(beide(), BIS);
    expect(gespielt).toEqual([]);
  });

  it('@HT-062 Olli Spiel 9 von Hand beendet → in der Halle kein Ton', async () => {
    const l = beide();
    const um = ENDE_A2 - 12_000;
    const schritte: ProbeSchritt[] = [{
      um,
      tu: () => {
        l.sende(CTX_11, [ev('MATCH_END', um, 2, 2 * ABSCHNITT_MS - 12_000)]);
        l.setzeSpiel(CTX_11.matchId, beendet(T0));
      },
    }];
    const { gespielt } = await probe(l, BIS, schritte);
    expect(gespielt).toEqual([]);
  });

  it('@HT-062 Spiel 11 ist beendet, Spiel 9 noch offen: sein Ton zum Ende von Spiel 11 kam, die Zeit von Spiel 9 tönt nicht', async () => {
    const elf = T0 + 60_000;
    const ende11 = ENDE_A2 - 15_000;
    const l = lage([spiel9(), spiel11(laeuft(elf)), spiel12()]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    l.sende(CTX_12, zweiterAbschnitt(elf));
    const { gespielt } = await probe(l, BIS, [{
      um: ende11,
      tu: () => {
        l.sende(CTX_12, [ev('MATCH_END', ende11, 2, 2 * ABSCHNITT_MS - 75_000)]);
        l.setzeSpiel(CTX_12.matchId, beendet(elf));
      },
    }]);
    expect(spielDerToene(gespielt)).toEqual([CTX_12.matchId]);
    expect(gespielt[0].at - ende11).toBeLessThanOrEqual(1000);
  });

  it('@HT-062 Spiel 11 gerade beendet, Spiel 9 wird von Hand beendet → das Halten erzeugt keinen Ton für Spiel 9', async () => {
    const elf = T0 + 60_000;
    const ende11 = ENDE_A2 - 100_000;
    const ende9 = ende11 + 4000;
    const l = lage([spiel9(), spiel11(laeuft(elf)), spiel12()], ende11 - 10_000);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    l.sende(CTX_12, zweiterAbschnitt(elf));
    const { gespielt } = await probe(l, ende9 + 12_000, [
      { um: ende11, tu: () => { l.sende(CTX_12, [ev('MATCH_END', ende11, 2, ABSCHNITT_MS)]); l.setzeSpiel(CTX_12.matchId, beendet(elf)); } },
      { um: ende9, tu: () => { l.sende(CTX_11, [ev('MATCH_END', ende9, 2, ABSCHNITT_MS)]); l.setzeSpiel(CTX_11.matchId, beendet(T0)); } },
    ]);
    expect(spielDerToene(gespielt)).toEqual([CTX_12.matchId]);
  });

  it('@HT-062 Spiel 11 wurde zwischen zwei Abfragen angepfiffen und beendet → das offene Spiel 9 wird nicht festgehalten und tönt nicht', async () => {
    const l = lage([spiel9(), spiel11(geplant), spiel12()]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    // kurz vor dem Ende von Spiel 9: ein Halten (10 s) reichte über dessen Ablauf hinaus
    const { gespielt } = await probe(l, BIS, [{ um: ENDE_A2 - 6000, tu: () => l.setzeSpiel(CTX_12.matchId, beendet(SPAET)) }]);
    expect(gespielt).toEqual([]);
  });
});

describe('@HT-062 Halten nach dem Spielwechsel', () => {
  it('@HT-062 das hängende Spiel 9 wird nie festgehalten: Spiel 11 ist laut Spielplan schon beendet → Spiel 12 ist aktuell', () => {
    const plan = (zeilen: ReturnType<typeof spielZeile>[]) => zeilen.map((z) => planSpielAus(z, '2026-11-28'));
    const wahl = erzeugeFeldWahl();
    expect(wahl(plan([spiel9(), spiel11(geplant), spiel12()]), [1], T0).get('field-1')?.id).toBe(CTX_11.matchId);
    expect(wahl(plan([spiel9(), spiel11(beendet(SPAET)), spiel12()]), [1], T0 + 1000).get('field-1')?.id).toBe(CTX_HF.matchId);
  });
});

describe('@HT-062 schon eingeplanter Ton für Spiel 9 (echte Laufzeit)', () => {
  for (const vorEndeMs of [8000, 2500]) {
    it(`@HT-062 Spiel 11 wird ${vorEndeMs} ms vor dem Ende von Spiel 9 angepfiffen → für Spiel 9 ertönt nichts`, async () => {
      const tab = new Tab({ start: VON, feldStand: 'echt' });
      const l = tab.lage;
      if (!l) {
        throw new Error('Testlage ohne echten Feldstand');
      }
      l.sb.tabellen.matches = [spiel9(), spiel11(geplant)];
      l.sende(CTX_11, zweiterAbschnitt(T0));
      await tab.starte();
      const anpfiff11 = ENDE_A2 - vorEndeMs;
      await tab.vor(BIS - VON, [{ um: anpfiff11, tu: () => { l.sende(CTX_12, anpfiff(anpfiff11)); l.setzeSpiel(CTX_12.matchId, laeuft(anpfiff11)); } }]);
      expect(tab.toene()).toEqual([]);
    });
  }
});

describe('Zwei angepfiffene Spiele: was bleibt, wie es war', () => {
  it('Gegenbeispiel: der Anpfiff von Spiel 11 wird zurückgenommen (wieder geplant, ohne Anpfiff) → Spiel 9 tönt wieder', async () => {
    const l = lage([spiel9(), spiel11(laeuft(SPAET))]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    const { gespielt } = await probe(l, BIS, [{ um: VON + 1000, tu: () => l.setzeSpiel(CTX_12.matchId, geplant) }]);
    expect(spielDerToene(gespielt)).toEqual([CTX_11.matchId]);
  });

  it('Gegenbeispiel: Anpfiff eines Spiels unbekannt → Spielfolge wie heute (Spiel 9 tönt)', async () => {
    const l = lage([spiel9(), spiel11({ match_status: 'running', actual_start: null })]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    const { gespielt } = await probe(l, BIS);
    expect(spielDerToene(gespielt)).toEqual([CTX_11.matchId]);
  });

  it('@HT-008 Gegenbeispiel: ein fortgesetztes Spiel ohne Folgespiel tönt an seinem neuen Ende wieder', async () => {
    const l = lage([spiel9(), spiel11(geplant)]);
    l.sende(CTX_11, zweiterAbschnitt(T0));
    const abpfiff = ENDE_A2 - 12_000;
    const fort = abpfiff + 3000;
    const { gespielt } = await probe(l, BIS + 15_000, [
      { um: abpfiff, tu: () => { l.sende(CTX_11, [ev('MATCH_END', abpfiff, 2, 2 * ABSCHNITT_MS - 12_000)]); l.setzeSpiel(CTX_11.matchId, beendet(T0)); } },
      { um: fort, tu: () => { l.sende(CTX_11, [ev('REOPEN', fort, 2, 2 * ABSCHNITT_MS - 12_000)]); l.setzeSpiel(CTX_11.matchId, laeuft(T0)); } },
    ]);
    expect(spielDerToene(gespielt)).toEqual([CTX_11.matchId, CTX_11.matchId]);
  });
});
