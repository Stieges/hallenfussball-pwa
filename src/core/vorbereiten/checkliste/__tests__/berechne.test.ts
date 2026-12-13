import { describe, expect, it } from 'vitest';
import { berechneZeilen } from '../berechne';
import { punktStand, zaehleOffene } from '../zaehlung';
import { DATUM, GEMESSEN, eingabe, finde } from './fixtures';

describe('@VS-022 Die App misst, was messbar ist (V1-eigene Zeilen)', () => {
  it('@VS-022 Z1 [Kern] ein Team heißt noch „Team 3“: Zeile „Teamname fehlt“, Ziel Zeile von Team 3, offen ab dem Anlegen, für die Berechtigten', () => {
    const teams = [
      { id: 't1', name: 'Adler' },
      { id: 't2', name: 'Bären' },
      { id: 't3', name: 'Team 3' },
    ];
    const zeilen = finde(berechneZeilen(eingabe({ teams, fertiggestellt: false })), 'teamname');
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      herkunft: 'V1',
      stand: 'offen',
      sichtbarFuer: 'berechtigte',
      ziel: { punkt: 'teams', detail: 't3' },
      abhakbar: false,
    });
  });

  it('@VS-022 Z2a [Kern] Entwurf aus dem Assistenten ohne Spielplan: „Pflichtangabe fehlt: Spielplan“, Ziel Spielplan, offen ab dem Anlegen', () => {
    const zeilen = finde(berechneZeilen(eingabe({ fertiggestellt: false, spielplanErzeugt: false })), 'pflichtangabe');
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      schluessel: 'pflichtangabe:spielplan',
      stand: 'offen',
      ziel: { punkt: 'spielplan' },
      sichtbarFuer: 'berechtigte',
    });
  });

  it('@VS-022 Z2b [Kern] Entwurf ohne Teams: „Pflichtangabe fehlt: Teams“, Ziel Teams, offen', () => {
    const zeilen = finde(berechneZeilen(eingabe({ fertiggestellt: false, teams: [] })), 'pflichtangabe');
    expect(zeilen.map((z) => z.schluessel)).toContain('pflichtangabe:teams');
    expect(zeilen.find((z) => z.schluessel === 'pflichtangabe:teams')).toMatchObject({
      stand: 'offen',
      ziel: { punkt: 'teams' },
    });
  });

  it('@VS-022 Z2c [Kern] eine Pflichtangabe der Grunddaten fehlt (Datum): „Pflichtangabe fehlt: Datum“, Ziel Grunddaten, offen', () => {
    const zeilen = finde(berechneZeilen(eingabe({ fertiggestellt: false, datum: null })), 'pflichtangabe');
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      schluessel: 'pflichtangabe:datum',
      stand: 'offen',
      ziel: { punkt: 'grunddaten' },
    });
  });

  it('@VS-022 Z10 [Kern] 3 von 15 Spielen mit gleichen oder unbekannten Trikotfarben: Zeile mit Zahl 3, Ziel Teams, offen', () => {
    const zeilen = finde(
      berechneZeilen(eingabe({ trikotfarben: { spieleGesamt: 15, spieleMitProblem: 3 } })),
      'trikotfarben',
    );
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      stand: 'offen',
      ziel: { punkt: 'teams' },
      parameter: { spiele: 3, von: 15 },
      sichtbarFuer: 'berechtigte',
    });
  });

  it('@VS-022 Z20 [Kern] Feld 2 hat keinen zugelassenen Helfer: Zeile „Feld 2 ohne Helfer“, Ziel Turniertag/Helfer, offen ab dem Fertigstellen', () => {
    const zeilen = finde(
      berechneZeilen(eingabe({}, { felderOhneHelfer: { wert: [2], gemessenUm: GEMESSEN } })),
      'feldOhneHelfer',
    );
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      stand: 'offen',
      ziel: { punkt: 'turniertagHelfer' },
      parameter: { feld: 2 },
      sichtbarFuer: 'berechtigte',
    });
  });

  it('@VS-022 Z21 [Kern] eine Beitrittsanfrage eines Helfers wartet: Zeile „1 Anfrage wartet“, Ziel Turniertag/Helfer, offen ab dem Fertigstellen', () => {
    const zeilen = finde(
      berechneZeilen(eingabe({}, { wartendeAnfragen: { wert: 1, gemessenUm: GEMESSEN } })),
      'anfrageWartet',
    );
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({ stand: 'offen', ziel: { punkt: 'turniertagHelfer' }, parameter: { anzahl: 1 } });
  });

  it('@VS-022 Z23 [Kern] fertiggestellt, mit Konto, nicht online geteilt: Zeile „nicht online geteilt“, Ziel Sichtbarkeit, offen', () => {
    const zeilen = finde(
      berechneZeilen(eingabe({}, { onlineGeteilt: { wert: false, gemessenUm: GEMESSEN } })),
      'onlineGeteilt',
    );
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({ stand: 'offen', ziel: { punkt: 'sichtbarkeit' }, sichtbarFuer: 'berechtigte' });
  });

  it('@VS-022 Z26 [Kern] 3 unversendete Änderungen auf dem Gerät: Zeile nur für dieses Gerät, zählt nicht in der Zahl für alle', () => {
    const zeilen = berechneZeilen(
      eingabe({}, { unversendeteAenderungen: { wert: 3, gemessenUm: GEMESSEN } }),
    );
    const zeile = finde(zeilen, 'unversendet');
    expect(zeile).toHaveLength(1);
    expect(zeile[0]).toMatchObject({ sichtbarFuer: 'diesesGeraet', ziel: { punkt: 'geraet' }, parameter: { anzahl: 3 } });
    expect(zaehleOffene(zeilen).offen).toBe(0);
  });

  it('@VS-022 [Kern] keine Zeile für eine Sache, die es nicht gibt: ohne Messwert zu Geräten oder Felder keine Bildschirm-, Lautsprecher- oder Testton-Zeile', () => {
    const arten = berechneZeilen(eingabe({ datum: DATUM.heute })).map((z) => z.art);
    for (const art of ['bildschirm', 'lautsprecher', 'helferHandy', 'testton'] as const) {
      expect(arten).not.toContain(art);
    }
  });
});

describe('Stand ohne Zeile für Entwürfe aus dem Assistenten (H3)', () => {
  it('@VS-011 H3 [Kern] Entwurf aus Prod ohne Spielplan und ohne Teams: Teams und Spielplan stehen „offen“ über echte Zeilen, nicht „erledigt“', () => {
    const e = eingabe({ fertiggestellt: false, teams: [], spielplanErzeugt: false, trikotfarben: { spieleGesamt: 0, spieleMitProblem: 0 } });
    const zeilen = berechneZeilen(e);
    expect(punktStand('teams', zeilen)).toBe('offen');
    expect(punktStand('spielplan', zeilen)).toBe('offen');
    expect(zaehleOffene(zeilen).offen).toBe(2);
  });
});

describe('@VS-035 Zählbeginn in den berechneten Zeilen', () => {
  const helferMessung = {
    felderOhneHelfer: { wert: [2], gemessenUm: GEMESSEN },
    wartendeAnfragen: { wert: 1, gemessenUm: GEMESSEN },
  } as const;

  it('@VS-035 Z1 [Kern] fertiggestellt, Turniertag in 5 Tagen: „Feld 2 ohne Helfer“ und „1 Anfrage wartet“ stehen da, offen, zählen mit', () => {
    const zeilen = berechneZeilen(eingabe({ datum: DATUM.in5Tagen }, helferMessung));
    expect(finde(zeilen, 'feldOhneHelfer')[0]?.stand).toBe('offen');
    expect(finde(zeilen, 'anfrageWartet')[0]?.stand).toBe('offen');
    expect(zaehleOffene(zeilen).offen).toBe(2);
  });

  it('@VS-035 Z2 [Kern] noch ein Entwurf: die beiden Helfer-Zeilen stehen noch nicht da', () => {
    const zeilen = berechneZeilen(eingabe({ fertiggestellt: false }, helferMessung));
    expect(finde(zeilen, 'feldOhneHelfer')).toHaveLength(0);
    expect(finde(zeilen, 'anfrageWartet')).toHaveLength(0);
  });

  it('@VS-035 Gegenbeispiel Gast [Kern] ohne Konto gibt es keine Helfer-Zeilen', () => {
    const zeilen = berechneZeilen(eingabe({ gast: true, datum: DATUM.heute }, helferMessung));
    expect(finde(zeilen, 'feldOhneHelfer')).toHaveLength(0);
    expect(finde(zeilen, 'anfrageWartet')).toHaveLength(0);
  });
});

describe('Ohne Netz: „nicht prüfbar“, nie „erledigt“', () => {
  it('@VS-025 [Kern] kein Netz: „online geteilt“ und die Helfer-Zeilen stehen „nicht prüfbar“, auch bei alten Messwerten; Teamnamen und Trikotfarben sind geprüft', () => {
    const zeilen = berechneZeilen(eingabe({}, {}, { netz: 'keins' }));
    for (const art of ['onlineGeteilt', 'feldOhneHelfer', 'anfrageWartet'] as const) {
      const z = finde(zeilen, art);
      expect(z, art).toHaveLength(1);
      expect(z[0]?.stand, art).toBe('nichtPruefbar');
    }
    expect(finde(zeilen, 'teamname')[0]?.stand).toBe('erledigt');
    expect(finde(zeilen, 'trikotfarben')[0]?.stand).toBe('erledigt');
  });

  it('@VS-025 [Kern] eine nicht prüfbare Zeile zählt nicht als offen und nicht als erledigt', () => {
    const zeilen = berechneZeilen(eingabe({}, {}, { netz: 'keins' }));
    expect(zaehleOffene(zeilen).offen).toBe(0);
    expect(zeilen.filter((z) => z.stand === 'nichtPruefbar').every((z) => z.stand !== 'erledigt')).toBe(true);
  });
});

describe('Gast, Rechte, Geräte', () => {
  it('@VS-030 [Kern] Gast: „Nur auf diesem Gerät“ steht als Hinweis, nicht als offene Zeile, und zählt nicht mit', () => {
    const zeilen = berechneZeilen(eingabe({ gast: true }, { onlineGeteilt: { wert: false, gemessenUm: GEMESSEN } }));
    const z = finde(zeilen, 'onlineGeteilt');
    expect(z).toHaveLength(1);
    expect(z[0]).toMatchObject({ stand: 'hinweis', ziel: { punkt: 'sichtbarkeit' } });
    expect(zaehleOffene(zeilen).offen).toBe(0);
  });

  it('@VS-031 [Kern] Turnierleitung und Co-Admin sehen dieselben Zeilen, ein Helfer sieht keine', () => {
    const messung = { felderOhneHelfer: { wert: [2], gemessenUm: GEMESSEN } };
    const olli = berechneZeilen(eingabe({}, messung, { rolle: 'turnierleitung' }));
    const maria = berechneZeilen(eingabe({}, messung, { rolle: 'coAdmin' }));
    const tom = berechneZeilen(eingabe({}, messung, { rolle: 'helfer' }));
    expect(olli.length).toBeGreaterThan(0);
    expect(maria).toEqual(olli);
    expect(tom).toEqual([]);
    expect(berechneZeilen(eingabe({}, messung, { rolle: 'keine' }))).toEqual([]);
  });

  it('@VS-036 [Kern] Zeilen für alle und Zeilen nur für dieses Gerät stehen getrennt; die Zahl für alle ist gleich', () => {
    const olli = berechneZeilen(eingabe({}, { unversendeteAenderungen: { wert: 3, gemessenUm: GEMESSEN } }));
    const maria = berechneZeilen(eingabe({}, { unversendeteAenderungen: { wert: 0, gemessenUm: GEMESSEN } }));
    const fuerAlle = (zs: typeof olli) => zs.filter((z) => z.sichtbarFuer === 'berechtigte');
    expect(fuerAlle(olli)).toEqual(fuerAlle(maria));
    expect(olli.filter((z) => z.sichtbarFuer === 'diesesGeraet').map((z) => z.art)).toEqual(['unversendet']);
    expect(maria.filter((z) => z.sichtbarFuer === 'diesesGeraet')).toEqual([]);
    expect(zaehleOffene(olli)).toEqual(zaehleOffene(maria));
  });

  it('@VS-024 [Kern] eine messbare Zeile bietet kein Abhaken an und nennt Messwert und Zeitpunkt (Beispiel „Feld 2 ohne Helfer“; die Bildschirm-Zeile kommt mit PR-3)', () => {
    const zeilen = berechneZeilen(
      eingabe({}, { felderOhneHelfer: { wert: [2], gemessenUm: GEMESSEN }, wartendeAnfragen: { wert: 1, gemessenUm: GEMESSEN } }),
    );
    const feld = finde(zeilen, 'feldOhneHelfer')[0];
    expect(feld?.abhakbar).toBe(false);
    expect(feld?.messung?.zeitpunkt).toEqual(GEMESSEN);
    expect(zeilen.every((z) => !z.abhakbar)).toBe(true);
  });
});
