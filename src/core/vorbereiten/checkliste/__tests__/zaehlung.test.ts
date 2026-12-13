import { describe, expect, it } from 'vitest';
import { berechneZeilen } from '../berechne';
import { anzeigeFuerLage, bestimmeLage } from '../lage';
import { punktStand, zaehleOffene } from '../zaehlung';
import { DATUM, GEMESSEN, JETZT, eingabe, turnier, zeile } from './fixtures';

/** Sechs Zeilen: 3 offen, 1 Warnung, 1 Hinweis, 1 erledigt (@VS-029). */
const SECHS_ZEILEN = [
  zeile({ schluessel: 'a', stand: 'offen' }),
  zeile({ schluessel: 'b', stand: 'offen' }),
  zeile({ schluessel: 'c', stand: 'offen' }),
  zeile({ schluessel: 'd', stand: 'warnung' }),
  zeile({ schluessel: 'e', stand: 'hinweis' }),
  zeile({ schluessel: 'f', stand: 'erledigt' }),
];

const lageMit = (t: Parameters<typeof turnier>[0]) => bestimmeLage(turnier(t), JETZT, 'Europe/Berlin');

describe('Zählregel (Kopf der Übersicht)', () => {
  it('@VS-029 Zählregel [Kern] offen und Warnung zählen, Hinweis und erledigt zählen nicht', () => {
    // Eine Empfehlung (wie bei @PB-032) bekommt einen eigenen Stand, sobald eine Scheibe sie liefert.
    expect(zaehleOffene(SECHS_ZEILEN)).toEqual({ offen: 4, davonWarnung: 1 });
  });

  it('Zählregel (Hilfstest): „nur dieses Gerät“ zählt nie in der Zahl für alle, auch wenn die Zeile offen ist', () => {
    const mitGeraet = [...SECHS_ZEILEN, zeile({ schluessel: 'g', stand: 'offen', sichtbarFuer: 'diesesGeraet' })];
    expect(zaehleOffene(mitGeraet)).toEqual({ offen: 4, davonWarnung: 1 });
  });

  it('@VS-029 Zählregel [Kern] ein Punkt mit nur einer Warnung trägt „Warnung“ und zählt als offen', () => {
    const nurWarnung = [zeile({ stand: 'warnung', ziel: { punkt: 'spielplan' } })];
    expect(punktStand('spielplan', nurWarnung)).toBe('warnung');
    expect(zaehleOffene(nurWarnung).offen).toBe(1);
  });

  it('@VS-029 Zählregel [Kern] ein Punkt steht „offen“, solange er mindestens eine offene Zeile hat, auch neben einer Warnung', () => {
    const gemischt = [
      zeile({ schluessel: 'w', stand: 'warnung', ziel: { punkt: 'spielplan' } }),
      zeile({ schluessel: 'o', stand: 'offen', ziel: { punkt: 'spielplan' } }),
    ];
    expect(punktStand('spielplan', gemischt)).toBe('offen');
  });
});

describe('Nicht prüfbar zählt als offen (Kopf der Übersicht, Vorschlag der Hauptsitzung)', () => {
  it('Zählregel Kopf der Übersicht [Kern] ohne Netz sinkt die Zahl nicht: „nicht prüfbar“ zählt als offen, der Punkt steht „offen“', () => {
    const mitNetz = berechneZeilen(
      eingabe({}, { felderOhneHelfer: { wert: [1, 2], gemessenUm: GEMESSEN } }),
    );
    const ohneNetz = berechneZeilen(
      eingabe({}, { felderOhneHelfer: { wert: [1, 2], gemessenUm: GEMESSEN } }, { netz: 'keins' }),
    );
    expect(zaehleOffene(mitNetz).offen).toBe(2);
    expect(zaehleOffene(ohneNetz).offen).toBeGreaterThanOrEqual(zaehleOffene(mitNetz).offen);
    const sichtbarkeit = berechneZeilen(eingabe({}, {}, { netz: 'keins' }));
    expect(punktStand('sichtbarkeit', sichtbarkeit)).toBe('offen');
  });
});

describe('@VS-029 Die Zahl offener Zeilen ist überall dieselbe (je Lage)', () => {
  it('@VS-029 Z1 [Kern] ein Entwurf: „4 offen“, Karte steht, keine Zahl oben', () => {
    const lage = lageMit({ fertiggestellt: false });
    expect(zaehleOffene(SECHS_ZEILEN)).toEqual({ offen: 4, davonWarnung: 1 });
    expect(anzeigeFuerLage(lage)).toEqual({ karte: true, zahlOben: false });
  });

  it('@VS-029 Z2 [Kern] fertiggestellt, Turniertag in 5 Tagen: dieselbe Zeile „4 offen“ auf der Karte', () => {
    const lage = lageMit({ datum: DATUM.in5Tagen });
    expect(zaehleOffene(SECHS_ZEILEN).offen).toBe(4);
    expect(anzeigeFuerLage(lage).karte).toBe(true);
  });

  it('@VS-029 Z3 [Kern] Vortag: dieselbe Zeile „4 offen“, und oben in der Übersicht steht die Zahl', () => {
    const lage = lageMit({ datum: DATUM.morgen });
    expect(zaehleOffene(SECHS_ZEILEN).offen).toBe(4);
    expect(anzeigeFuerLage(lage)).toEqual({ karte: true, zahlOben: true });
  });

  it('@VS-029 Z4 [Kern] heute ist Turniertag: keine Zeile auf der Karte, Übersicht und Liste zeigen weiter „4 offen“', () => {
    const lage = lageMit({ datum: DATUM.heute });
    expect(zaehleOffene(SECHS_ZEILEN).offen).toBe(4);
    expect(anzeigeFuerLage(lage).karte).toBe(false);
  });
});

describe('@VS-011 Jeder Punkt der Übersicht zeigt seinen Stand', () => {
  const staende = (e = eingabe()) => {
    const zeilen = berechneZeilen(e);
    return (p: Parameters<typeof punktStand>[0]) => punktStand(p, zeilen);
  };

  it('@VS-011 Z1 [Kern] Grunddaten sind vollständig: „erledigt“', () => {
    expect(staende()('grunddaten')).toBe('erledigt');
  });

  it('@VS-011 Z2 [Kern] Teams enthalten noch Platzhalter-Namen: „offen“', () => {
    const e = eingabe({
      teams: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `t${n}`, name: `Team ${n}` })),
    });
    expect(staende(e)('teams')).toBe('offen');
  });

  // Vor PR-6b neu schreiben, sobald `TurnierSicht` ein Ende der Hallenzeit trägt: dieser Test reicht kein Ende ein
  // und wird darum auch mit einer Quelle nicht von selbst rot.
  // Befund: die Anforderung nennt Zeile 3, im Modell gibt es kein Ende der Hallenzeit, also keine Quelle
  // (Vermerk an @VS-011 vom 13.12.; Plan Abschnitt 0.3 „Noch offen“; Klärung vor PR-6b).
  it.fails('@VS-011 Z3 [Kern] Spielplan hat wegen zu knapper Hallenzeit eine Warnung: „Warnung“ (Quelle fehlt, Befund: Vermerk @VS-011 / Plan 0.3)', () => {
    // Eingabe: erzeugter Spielplan, der über das Ende der Hallenzeit hinausläuft. Das Modell kann das nicht ausdrücken.
    expect(staende(eingabe({ spielplanErzeugt: true }))('spielplan')).toBe('warnung');
  });

  it('@VS-011 Z4 [Kern] Sichtbarkeit, nichts fehlt: „nichts zu tun“, nie „kein Stand“', () => {
    expect(staende(eingabe({ fertiggestellt: false }))('sichtbarkeit')).toBe('nichtsZuTun');
  });

  it('@VS-011 Gegenbeispiel [Kern] Gefahrenbereich, Erscheinungsbild und Sponsoren, Personen, Regeln und Zeiten: „nichts zu tun“', () => {
    const stand = staende();
    for (const punkt of ['gefahrenbereich', 'erscheinungUndSponsoren', 'personen', 'regelnUndZeiten'] as const) {
      expect(stand(punkt)).toBe('nichtsZuTun');
    }
  });
});
