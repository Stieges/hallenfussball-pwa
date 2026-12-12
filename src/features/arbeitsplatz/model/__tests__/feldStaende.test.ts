/**
 * Stand und Restzeit je Feld (Ebene „Regel“), aus dem Gherkin von @AB-034 und @AB-045
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Reine Funktion, ohne React und ohne Engine.
 */
import { describe, expect, it } from 'vitest';
import { feldStaende, type SpielMomentaufnahme } from '../feldStaende';
import type { FeldLage } from '../leerHinweis';

const laeuft = (feld: number, spielId: string): FeldLage => ({ feld, offen: 1, laufend: { nummer: feld * 10, anpfiffMs: 0, spielId } });
const steht = (feld: number): FeldLage => ({ feld, offen: 1, laufend: null });
/** Abschnitt von 10:00, gespielt 5:50 → Restzeit 4:10 */
const MOMENT: Record<string, SpielMomentaufnahme> = {
  m11: { tore: { heim: 1, gast: 0 }, uhr: { limitMs: 600_000, gespieltMs: 350_000 } },
  m21: { tore: { heim: 2, gast: 2 }, uhr: { limitMs: 480_000, gespieltMs: 90_000 } },
};
const aufnahme = (id: string): SpielMomentaufnahme | undefined => MOMENT[id];

describe('@AB-034 Der Feld-Umschalter nennt je Feld den Stand und die Restzeit [Regel]', () => {
  it('@AB-034 Zeile 2 [Regel] zwei Felder, auf Feld 1 läuft Spiel 11 mit 1 : 0 bei 4:10 Restzeit, auf Feld 2 steht Spiel 12 bereit: Feld 1 mit Stand und Restzeit, Feld 2 ohne Spiel', () => {
    const [eins, zwei] = feldStaende([laeuft(1, 'm11'), steht(2)], aufnahme);
    expect(eins).toEqual({ feld: 1, laeuft: true, tore: { heim: 1, gast: 0 }, rest: '4:10' });
    expect(zwei).toEqual({ feld: 2, laeuft: false, tore: null, rest: null });
  });

  it('@AB-034 Zeile 3 [Regel] zwei Felder, auf beiden läuft ein Spiel: jedes Feld trägt Stand und Restzeit seines eigenen Spiels', () => {
    const [eins, zwei] = feldStaende([laeuft(1, 'm11'), laeuft(2, 'm21')], aufnahme);
    expect(eins).toMatchObject({ tore: { heim: 1, gast: 0 }, rest: '4:10' });
    expect(zwei).toMatchObject({ tore: { heim: 2, gast: 2 }, rest: '6:30' });
  });

  it('Zusatz (ohne Kennung) [Regel] zu @AB-034 Zeile 3: die Engine-Sicht des Geräts fehlt noch: der Stand steht da, die Restzeit nicht (keine erfundene Zahl)', () => {
    const [eins] = feldStaende([laeuft(1, 'm11')], () => ({ tore: { heim: 1, gast: 0 }, uhr: null }));
    expect(eins).toEqual({ feld: 1, laeuft: true, tore: { heim: 1, gast: 0 }, rest: null });
  });

  it('Zusatz (ohne Kennung) [Regel] zu @AB-034 Zeile 3: die Restzeit wird nie negativ', () => {
    const [eins] = feldStaende([laeuft(1, 'm11')], () => ({ tore: { heim: 0, gast: 0 }, uhr: { limitMs: 600_000, gespieltMs: 650_000 } }));
    expect(eins?.rest).toBe('0:00');
  });
});

describe('@AB-034 Die Restzeit im Umschalter ist dieselbe Zahl wie auf der Tafel (Plan R-5) [Regel]', () => {
  it('Zusatz (ohne Kennung) [Regel] zu @AB-034 Zeile 3: nicht ganze Sekunden: gespielt 350,5 s von 600 s zeigt 4:10 wie die Tafel (gespielte Zeit wird abgerundet), nicht 4:09', () => {
    const [eins] = feldStaende([laeuft(1, 'm11')], () => ({ tore: { heim: 0, gast: 0 }, uhr: { limitMs: 600_000, gespieltMs: 350_500 } }));
    expect(eins?.rest).toBe('4:10');
  });

  it('Zusatz (ohne Kennung) [Regel] zu @AB-034 Zeile 3: in der Halbzeitpause steht die Restzeit der Pause, nicht 0:00', () => {
    const [eins] = feldStaende([laeuft(1, 'm11')], () => ({ tore: { heim: 1, gast: 0 }, uhr: { limitMs: 600_000, gespieltMs: 600_000, pauseRestMs: 45_500 } }));
    expect(eins?.rest).toBe('0:45');
  });

  it('Zusatz (ohne Kennung) [Regel] zu @AB-034 Zeile 3: Uhrart und Abschnitt gehen in dieselbe Rechnung wie bei der Tafel ein (Verlängerung rechnet mit ihrer Länge)', () => {
    const [eins] = feldStaende([laeuft(1, 'm11')], () => ({ tore: { heim: 0, gast: 0 }, uhr: { limitMs: 180_000, gespieltMs: 60_900, abschnitt: 3, abschnitte: 2, verlaengerung: true } }), { uhrArt: 'durchlaufend-letzte-minute-angehalten', schlussphaseMinuten: 1 });
    expect(eins?.rest).toBe('2:00');
  });
});

describe('@AB-045 Kein Feld zeigt „0 : 0“ oder „00:00“ für ein Spiel, das nicht läuft [Regel]', () => {
  it('@AB-045 Rest [Regel] ein Feld ohne laufendes Spiel trägt weder Stand noch Restzeit', () => {
    const [eins, zwei] = feldStaende([steht(1), steht(2)], aufnahme);
    for (const f of [eins, zwei]) { expect(f).toMatchObject({ laeuft: false, tore: null, rest: null }); }
  });
});
