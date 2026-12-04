/**
 * Befehl loeschen (PR-11a Task 11a.2): RETRACT mit Probelauf, Matrix Phase × Aktion aus Plan 4d (Engine heute),
 * dazu @AE-032 (Helfer bis zum Abpfiff, drei Zeilen) und @AE-030 (Foul nach dem Abpfiff, Leitung).
 * Die Matrix steht nicht im Gherkin; ihre Zellen sind in den Fixtures 72c–72j festgehalten. Echte Engine.
 * Nicht auf dieser Ebene prüfbar: die zwei getrennten Fenster aus @AE-030 (je Vorgang und je Feld, PR-10/15).
 */
import { describe, expect, it } from 'vitest';
import { effectiveScoreFor, type Actor } from '../../..';
import { anbieten } from '../../anbieten';
import { loeschen } from '../loeschen';
import type { BefehlGrund } from '../befehlTypen';
import { PHASEN } from './phasen';
import { A, anpfiff, anwenden, bauen, ctx, ev, jetztBei, regeln } from './spielAufbau';

function loesche(phase: string, zielId: string, akteur: Actor = 'helper') {
  const spiel = PHASEN[phase]();
  return { spiel, ergebnis: loeschen(spiel.state, ctx, { zielId, akteur, jetzt: spiel.jetzt, ereignisId: 'neu' }) };
}

const aenderung = ev('aend', 'AMEND', 250, 1, null, { targetId: 'g1', payload: { playerNumber: 9 } });

describe('loeschen', () => {
  it('läuft: baut ein RETRACT mit der übergebenen ID; Anwenden nimmt das Tor aus dem Stand', () => {
    const { spiel, ergebnis } = loesche('laeuft', 'g1');
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) {return;}
    expect(ergebnis.ereignis).toMatchObject({ id: 'neu', type: 'RETRACT', targetId: 'g1', actor: 'helper', at: spiel.jetzt });
    const danach = anwenden(spiel.state, ergebnis.ereignis);
    expect(danach.retracted).toContain('g1');
    expect(effectiveScoreFor(danach, A)).toBe(effectiveScoreFor(spiel.state, A) - 1);
  });

  it.each([
    ['läuft: Foul', 'laeuft', 'f1', 'helper', null],
    ['pausiert: Tor', 'pausiert', 'g1', 'helper', null],
    ['Halbzeitpause: Tor der regulären Phase geht (Review 4 R4-11)', 'halbzeitpause', 'g1', 'helper', null],
    ['Halbzeitpause: Karte geht', 'halbzeitpause', 'c1', 'helper', null],
    ['K.-o.-Entscheidung offen: gesperrt', 'entscheidungOffen', 'g1', 'helper', 'entscheidungOffen'],
    ['Verlängerung: Tor der regulären Zeit gesperrt (B-U15)', 'verlaengerung', 'g1', 'helper', 'regulaeresTorInVerlaengerung'],
    ['Verlängerung: Verlängerungstor geht', 'verlaengerung', 'g_ot2', 'helper', null],
    ['Verlängerung: Foul geht', 'verlaengerung', 'f1', 'helper', null],
    ['Pause vor der Verlängerung: Tor gesperrt', 'pauseVorVerlaengerung', 'g1', 'helper', 'pauseVorVerlaengerung'],
    ['Strafstoßschießen: Tor gesperrt', 'strafstossschiessen', 'g1', 'helper', 'strafstossschiessen'],
    ['Strafstoßschießen: nur ein Schuss geht', 'strafstossschiessen', 'k1', 'helper', null],
    ['beendet: Foul durch die Turnierleitung (@AE-030)', 'beendet', 'f1', 'leitung', null],
    ['beendet: Tor gesperrt, nur über „Ergebnisse korrigieren“', 'beendet', 'g1', 'leitung', 'beendetKeineTore'],
    ['beendet: Karte gesperrt bis F-18', 'beendet', 'c1', 'leitung', 'beendetKarteWechselGesperrt'],
    ['beendet: Zeitstrafe gesperrt bis F-18', 'beendet', 'p1', 'leitung', 'beendetKarteWechselGesperrt'],
    ['beendet: Wechsel gesperrt bis F-18', 'beendet', 'w1', 'leitung', 'beendetKarteWechselGesperrt'],
  ] satisfies [string, string, string, Actor, BefehlGrund | null][])('Matrix 4d, %s', (_name, phase, zielId, akteur, grund) => {
    const { ergebnis } = loesche(phase, zielId, akteur);
    if (grund === null) {
      expect(ergebnis.ok).toBe(true);
    } else {
      expect(ergebnis).toEqual({ ok: false, grund });
    }
  });

  describe('@AE-032 Ein Helfer macht rückgängig wie die Leitung, aber nur bis zum Abpfiff', () => {
    it('Zeile 1 „angepfiffen und läuft“: das Tor lässt sich löschen', () => {
      expect(loesche('laeuft', 'g1', 'helper').ergebnis.ok).toBe(true);
    });
    it('Zeile 2 „in der Halbzeitpause“: das Tor lässt sich löschen', () => {
      expect(loesche('halbzeitpause', 'g1', 'helper').ergebnis.ok).toBe(true);
    });
    it('Zeile 3 „abgepfiffen“: ein Helfer bekommt nur den Weg über die Turnierleitung', () => {
      expect(loesche('beendet', 'g1', 'helper').ergebnis).toEqual({ ok: false, grund: 'nurTurnierleitung' });
    });
  });

  it('@AE-030 ein Foul nach dem Abpfiff nimmt nur die Turnierleitung zurück, nicht der Helfer', () => {
    expect(loesche('beendet', 'f1', 'helper').ergebnis).toEqual({ ok: false, grund: 'nurTurnierleitung' });
    const { spiel, ergebnis } = loesche('beendet', 'f1', 'leitung');
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) {return;}
    expect(anwenden(spiel.state, ergebnis.ereignis).fouls.map((foul) => foul.id)).not.toContain('f1');
  });

  it('ein unbekanntes Ziel und ein schon rückgängig gemachtes Ereignis sind gesperrt, mit Grund', () => {
    expect(loesche('laeuft', 'gibt-es-nicht').ergebnis).toEqual({ ok: false, grund: 'unbekanntesZiel' });
    expect(loesche('laeuft', 'g3').ergebnis).toEqual({ ok: false, grund: 'schonZurueckgenommen' });
  });

  it('Review PR-603 L3: Anpfiff und Änderung (AMEND) sind keine Ziele von „Löschen“ (Uhr-Korrektur und Korrektur sind es über LOESCHBAR ebenfalls nicht, ohne eigenen Test)', () => {
    const spiel = PHASEN.laeuft();
    const mit = anwenden(spiel.state, aenderung);
    for (const zielId of ['start', 'aend']) {
      expect(loeschen(mit, ctx, { zielId, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'neu' }), zielId).toEqual({ ok: false, grund: 'nichtErlaubt' });
    }
  });

  it('Review PR-601 C4: in der Halbzeitpause nennt der Befehl „veralteterStand“ statt „halbzeitpause“, wenn die Engine das ablehnt', () => {
    // Tor, dann Direkteintrag der Turnierleitung (Überschreibung), Spiel wieder offen, Halbzeitpause: das Tor liegt vor der Überschreibung.
    const state = bauen([
      anpfiff(regeln()),
      ev('tor', 'GOAL', 60, 1, 60_000, { teamId: A }),
      ev('direkt', 'RESULT_ENTRY', 100, null, null, { payload: { scores: { [ctx.teamAId]: 2, [ctx.teamBId]: 0 }, basedOn: 'tor' } }, 'leitung'),
      ev('auf', 'REOPEN', 110, 1, null, {}, 'leitung'),
      ev('hz', 'SECTION_END', 600, 1, 600_000),
    ]);
    expect(state.status).toBe('section_break');
    const eingabe = { zielId: 'tor', akteur: 'helper' as const, jetzt: jetztBei(700), ereignisId: 'neu' };
    expect(anbieten(state, ctx, { art: 'rueckgaengig', zielId: 'tor' }, 'helper', eingabe.jetzt)).toEqual({ ok: false, grund: 'halbzeitpause' });
    expect(loeschen(state, ctx, eingabe)).toEqual({ ok: false, grund: 'veralteterStand' });
  });
});
