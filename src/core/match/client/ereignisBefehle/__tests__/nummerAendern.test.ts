/**
 * Befehl nummerAendern (PR-11a Task 11a.1): Tests aus dem Gherkin, @AE-004, @AE-005 (mit @SL-172), @AE-032.
 * Grenzen der Nummer: 0, 1, 99, 100 je ein eigener Fall. Engine echt, nichts nachgebaut.
 */
import { describe, expect, it } from 'vitest';
import { effectiveScoreFor, type Actor } from '../../..';
import { nummerAendern } from '../nummerAendern';
import { PHASEN } from './phasen';
import { A, anpfiff, anwenden, B, bauen, ctx, ev, jetztBei, regeln } from './spielAufbau';

const mitTor = () => bauen([anpfiff(regeln()), ev('tor', 'GOAL', 60, 1, 60_000, { teamId: A, payload: { playerNumber: 7 } })]);

function aendern(state: ReturnType<typeof mitTor>, nummer: number, akteur: Actor = 'helper', zielId = 'tor') {
  return nummerAendern(state, ctx, { zielId, nummer, akteur, jetzt: jetztBei(120), ereignisId: 'neu' });
}

describe('nummerAendern', () => {
  it('@AE-004 Eine Änderung gilt sofort: ein AMEND, ohne Speichern; Spiel 11 steht weiter 1:0', () => {
    const state = mitTor();
    const ergebnis = aendern(state, 9);
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) {return;}
    expect(ergebnis.ereignis).toMatchObject({ id: 'neu', type: 'AMEND', targetId: 'tor', payload: { playerNumber: 9 } });
    const danach = anwenden(state, ergebnis.ereignis);
    expect(danach.details.tor.playerNumber).toBe(9);
    expect([effectiveScoreFor(danach, A), effectiveScoreFor(danach, B)]).toEqual([1, 0]);
    expect(Object.keys(danach.accepted)).toHaveLength(Object.keys(state.accepted).length + 1);
  });

  it('@AE-005 Taste „9“ bei einem Tor ohne Nummer: die Nummer 9 gilt sofort, nichts anderes ändert sich (Regel; die Markierung der Taste ist Fläche, PR-11)', () => {
    const state = bauen([anpfiff(regeln()), ev('ohne', 'GOAL', 60, 1, 60_000, { teamId: A })]);
    const ergebnis = aendern(state, 9, 'helper', 'ohne');
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { type: 'AMEND', targetId: 'ohne', payload: { playerNumber: 9 } } });
    if (!ergebnis.ok) {return;}
    const danach = anwenden(state, ergebnis.ereignis);
    expect(danach.details.ohne).toEqual({ playerNumber: 9 });
    expect(danach.goals).toEqual(state.goals);
  });

  it('@AE-005 „Andere Nr.“: die Nummer 21 über 20 ist möglich', () => {
    expect(aendern(mitTor(), 21)).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 21 } } });
  });

  it('@SL-172 Zeile „7“: zählt mit #7 (der Befehl übernimmt die 7 unverändert)', () => {
    const state = bauen([anpfiff(regeln()), ev('tor', 'GOAL', 60, 1, 60_000, { teamId: A, payload: { playerNumber: 9 } })]);
    const ergebnis = aendern(state, 7);
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 7 } } });
    if (!ergebnis.ok) {return;}
    expect(anwenden(state, ergebnis.ereignis).details.tor.playerNumber).toBe(7);
  });

  it('@SL-172 Zeile „99“: zählt mit #99 (obere Grenze)', () => {
    const ergebnis = aendern(mitTor(), 99);
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 99 } } });
    if (!ergebnis.ok) {return;}
    expect(anwenden(mitTor(), ergebnis.ereignis).details.tor.playerNumber).toBe(99);
  });

  it('@AE-005 @SL-172 Grenze unten: die Nummer 1 ist möglich', () => {
    expect(aendern(mitTor(), 1)).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 1 } } });
  });

  it('@AE-005 @SL-172 Zeile „0“: Aber 0 ist keine Nummer: abgelehnt, nichts gebaut', () => {
    expect(aendern(mitTor(), 0)).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  it('@AE-005 @SL-172 Zeile „100“: 100 ist keine Nummer', () => {
    expect(aendern(mitTor(), 100)).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  it('@SL-172 Zeile „7a“: keine ganze Zahl; die Fläche parst „7a“ zu NaN, der Befehl lehnt NaN ab (Ersatz für eine Texteingabe, die erst die Fläche kennt)', () => {
    expect(Number('7a')).toBeNaN();
    expect(aendern(mitTor(), Number('7a'))).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  it.each([-1, 9.5])('@SL-172 %s ist keine Nummer (weitere Randfälle)', (nummer) => {
    expect(aendern(mitTor(), nummer)).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  it('@SL-172 die Nummernprüfung kommt vor der Zielprüfung', () => {
    expect(aendern(mitTor(), 0, 'helper', 'gibt-es-nicht')).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  describe('@AE-032 Ein Helfer ändert wie die Leitung, aber nur bis zum Abpfiff', () => {
    it('Zeile 1 „angepfiffen und läuft“: die Änderung gilt sofort', () => {
      const spiel = PHASEN.laeuft();
      expect(nummerAendern(spiel.state, ctx, { zielId: 'g1', nummer: 9, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'neu' }).ok).toBe(true);
    });

    it('Zeile 2 „in der Halbzeitpause“: die Änderung gilt sofort', () => {
      const spiel = PHASEN.halbzeitpause();
      expect(nummerAendern(spiel.state, ctx, { zielId: 'g1', nummer: 9, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'neu' }).ok).toBe(true);
    });

    it('Zeile 3 „abgepfiffen“: ein Helfer ändert eine GESETZTE Nummer nicht, nur die Turnierleitung (Entscheidung des Product Owners)', () => {
      const spiel = PHASEN.beendet();
      const eingabe = { zielId: 'g1', nummer: 9, jetzt: spiel.jetzt, ereignisId: 'neu' };
      expect(nummerAendern(spiel.state, ctx, { ...eingabe, akteur: 'helper' })).toEqual({ ok: false, grund: 'nurTurnierleitung' });
      expect(nummerAendern(spiel.state, ctx, { ...eingabe, akteur: 'leitung' }).ok).toBe(true);
    });

    it('Zeile 3 „abgepfiffen“: ein Helfer trägt eine LEER gebliebene Nummer noch ein (Nachtrag nach @SL-061, Entscheidung des Product Owners), ändert sie dann aber nicht mehr', () => {
      const spiel = PHASEN.beendet();
      const eingabe = { zielId: 'g2', nummer: 8, akteur: 'helper' as const, jetzt: spiel.jetzt, ereignisId: 'neu' };
      const ergebnis = nummerAendern(spiel.state, ctx, eingabe);
      expect(ergebnis.ok).toBe(true);
      if (!ergebnis.ok) {return;}
      const danach = anwenden(spiel.state, ergebnis.ereignis);
      expect(nummerAendern(danach, ctx, { ...eingabe, nummer: 9, ereignisId: 'neu2' })).toEqual({ ok: false, grund: 'nurTurnierleitung' });
    });
  });

  describe('Phasen (die Matrix 4d hat für die Nummer keine eigene Zeile; die Engine nimmt AMEND in jeder Phase)', () => {
    it.each(Object.keys(PHASEN))('%s: die Nummer eines Tors lässt sich ändern (Verlängerung: siehe @AE-075)', (phase) => {
      const spiel = PHASEN[phase]();
      const akteur: Actor = phase === 'beendet' ? 'leitung' : 'helper';
      expect(nummerAendern(spiel.state, ctx, { zielId: 'g1', nummer: 9, akteur, jetzt: spiel.jetzt, ereignisId: 'neu' }).ok).toBe(true);
    });
  });

  describe('@AE-075 Während der Verlängerung: Rückennummer ändern bleibt möglich (Entscheidung des Product Owners „V2 b“)', () => {
    const inVerlaengerung = (zielId: string) => {
      const spiel = PHASEN.verlaengerung();
      return nummerAendern(spiel.state, ctx, { zielId, nummer: 9, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'neu' });
    };

    it('@AE-075 Zeile „die Rückennummer eines Tors der regulären Zeit ändern“: geht wie sonst (die Nummer ändert den Stand nicht)', () => {
      const spiel = PHASEN.verlaengerung();
      expect(spiel.state.goals.find((tor) => tor.id === 'g1')?.phase).toBe('regular');
      expect(inVerlaengerung('g1')).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 9 } } });
    });
    it('@AE-075 Zeile „ein Foul der regulären Zeit … ändern“: die Nummer geht wie sonst', () => {
      expect(inVerlaengerung('f1').ok).toBe(true);
    });
    it('@AE-075 Zeile „eine Karte der regulären Zeit … ändern“: die Nummer geht wie sonst', () => {
      expect(inVerlaengerung('c1').ok).toBe(true);
    });
    it('@AE-075 Zeile „eine Zeitstrafe der regulären Zeit … ändern“: die Nummer geht wie sonst', () => {
      expect(inVerlaengerung('p1').ok).toBe(true);
    });
    it('@AE-075 Zeile „ein Tor der Verlängerung … ändern“: die Nummer geht wie sonst', () => {
      expect(inVerlaengerung('g_ot2').ok).toBe(true);
    });
    // Team, Art, Minute und Dauer ändern gehört zu PR-22 (Bearbeiten-Schirm), dort kein Befehl in PR-11a.
    it.todo('@AE-075 Zeile „Team, Art oder Minute eines Tors der regulären Zeit ändern“ in der Verlängerung: gesperrt, Hinweis „über die Korrektur“ (PR-22, kein Befehl in PR-11a)');
    it.todo('@AE-075 Zeile „ein Foul, eine Karte oder eine Zeitstrafe der regulären Zeit nachtragen oder ändern“, Teil „ändern“ (Team, Art, Minute, Dauer): geht wie sonst (PR-22, kein Befehl in PR-11a)');
    it.todo('@AE-075 Zeile „ein Tor der Verlängerung nachtragen, ändern oder wiederherstellen“, Teil „ändern“ (Team, Art, Minute): geht wie sonst (PR-22, kein Befehl in PR-11a)');
  });

  it('ein unbekanntes Ziel, ein rückgängig gemachtes Ereignis und ein Anpfiff sind gesperrt, mit Grund', () => {
    const spiel = PHASEN.laeuft();
    const probe = (zielId: string) => nummerAendern(spiel.state, ctx, { zielId, nummer: 9, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'neu' });
    expect(probe('gibt-es-nicht')).toEqual({ ok: false, grund: 'unbekanntesZiel' });
    expect(probe('g3')).toEqual({ ok: false, grund: 'schonZurueckgenommen' });
    expect(probe('start')).toEqual({ ok: false, grund: 'nichtErlaubt' });
  });
});
