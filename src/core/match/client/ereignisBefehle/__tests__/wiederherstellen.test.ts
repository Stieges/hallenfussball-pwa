/**
 * Befehl wiederherstellen (PR-11a Task 11a.3, Plan 4d): @AE-027 (vier Zeilen), Matrix Phase × Aktion, Fixtures 72a/72b/72c/72h.
 * Das 45-Sekunden-Fenster liegt in `fenster.ts` (`wiederherstellenOffen`, PR-09), nicht im Befehl; die Zeilen 3 und 4 von
 * @AE-027 prüfen deshalb die Verknüpfung „Fenster offen UND Befehl ok“, die die Oberfläche (PR-10) bildet.
 */
import { describe, expect, it } from 'vitest';
import { applyEvent, continueLog, effectiveScoreFor } from '../../..';
import { anbietenEreignis } from '../../anbieten';
import { wiederherstellenOffen } from '../../../fenster';
import { wiederherstellenId } from '../../wiederherstellenId';
import { wiederherstellen } from '../wiederherstellen';
import { PHASEN } from './phasen';
import { A, anpfiff, anwenden, B, bauen, ctx, ev, jetztBei, regeln, sek, T0 } from './spielAufbau';

function stelleHer(phase: string, rueckgaengigId: string, jetztSek?: number) {
  const spiel = PHASEN[phase]();
  const jetzt = jetztSek === undefined ? spiel.jetzt : jetztBei(jetztSek);
  return { spiel, ergebnis: wiederherstellen(spiel.state, ctx, { rueckgaengigId, akteur: 'helper', jetzt }) };
}

describe('wiederherstellen', () => {
  describe('@AE-027 Jedes „Rückgängig“ bietet bis einschließlich 45 Sekunden „Wiederherstellen“', () => {
    it('Zeile 1 (Tor, 10 s): stellt das Tor mit seiner Zeit und Nummer her, mit fester ID', () => {
      const { spiel, ergebnis } = stelleHer('laeuft', 'r_g3', 210);
      expect(ergebnis.ok).toBe(true);
      if (!ergebnis.ok) {return;}
      expect(ergebnis.ereignis).toMatchObject({
        id: wiederherstellenId('r_g3'),
        type: 'GOAL',
        teamId: A,
        section: 1,
        clockMs: 170_000,
        payload: { playerNumber: 5 },
      });
      const danach = anwenden(spiel.state, ergebnis.ereignis);
      expect(effectiveScoreFor(danach, A)).toBe(effectiveScoreFor(spiel.state, A) + 1);
      expect(danach.details[wiederherstellenId('r_g3')].playerNumber).toBe(5);
      expect(danach.goals.find((tor) => tor.id === wiederherstellenId('r_g3'))?.atMs).toBe(170_000);
    });

    it('Zeile 2 (Foul, 45 s): stellt das Foul her', () => {
      const { spiel, ergebnis } = stelleHer('laeuft', 'r_f2', 246);
      expect(ergebnis.ok).toBe(true);
      if (!ergebnis.ok) {return;}
      expect(ergebnis.ereignis).toMatchObject({ type: 'FOUL', teamId: B, clockMs: 175_000 });
      expect(anwenden(spiel.state, ergebnis.ereignis).fouls.some((foul) => foul.id === wiederherstellenId('r_f2'))).toBe(true);
    });

    // Auf Befehls-Ebene nichts Eigenes: die Frist gehört `wiederherstellenOffen`. Geprüft wird die Verknüpfung der Oberfläche.
    it('Zeile 3 (Karte, 46 s): der Befehl wäre möglich, das Fenster ist zu, also wird nichts angeboten', () => {
      const rueckgaengigAt = T0 + sek(202);
      const { ergebnis } = stelleHer('laeuft', 'r_c2', 248);
      const lage = { folgespielAngepfiffen: false, abgepfiffen: false };
      expect(ergebnis.ok).toBe(true);
      expect(wiederherstellenOffen(rueckgaengigAt, T0 + sek(248), lage) && ergebnis.ok).toBe(false);
      expect(wiederherstellenOffen(rueckgaengigAt, T0 + sek(247), lage) && ergebnis.ok).toBe(true);
    });

    it('Zeile 4 (Tor, 20 s, Folgespiel angepfiffen): der Befehl wäre möglich, das Fenster ist zu', () => {
      const rueckgaengigAt = T0 + sek(200);
      const { ergebnis } = stelleHer('laeuft', 'r_g3', 220);
      expect(ergebnis.ok).toBe(true);
      expect(wiederherstellenOffen(rueckgaengigAt, T0 + sek(220), { folgespielAngepfiffen: true, abgepfiffen: false }) && ergebnis.ok).toBe(false);
    });
  });

  it('nimmt die Nummer aus state.details, auch wenn sie nach dem Tor geändert wurde (@AE-027 „mit Zeit und Nummer“)', () => {
    const state = bauen([
      anpfiff(regeln()),
      ev('tor', 'GOAL', 60, 1, 60_000, { teamId: A, payload: { playerNumber: 7 } }),
      ev('aend', 'AMEND', 70, 1, null, { targetId: 'tor', payload: { playerNumber: 9 } }),
      ev('rueck', 'RETRACT', 80, 1, null, { targetId: 'tor' }),
    ]);
    const ergebnis = wiederherstellen(state, ctx, { rueckgaengigId: 'rueck', akteur: 'helper', jetzt: jetztBei(90) });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 9 } } });
  });

  it('Fixture 72a: ein Ereignis mit früherer Rechenzeit als der letzte Eintrag wird angenommen (Voraussetzung)', () => {
    const { spiel, ergebnis } = stelleHer('laeuft', 'r_g3');
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) {return;}
    const letzteZeit = Math.max(...Object.values(spiel.state.accepted).map((e) => e.clockMs ?? 0));
    expect(ergebnis.ereignis.clockMs ?? 0).toBeLessThan(letzteZeit);
    expect(applyEvent(spiel.state, ergebnis.ereignis, ctx).status).toBe('accepted');
  });

  it('Fixture 72b, zwei Geräte: dieselbe ID, das zweite Ereignis ist eine Wiederholung, nicht ein zweites Tor', () => {
    const spiel = PHASEN.laeuft();
    const geraet1 = wiederherstellen(spiel.state, ctx, { rueckgaengigId: 'r_g3', akteur: 'helper', jetzt: jetztBei(210) });
    const geraet2 = wiederherstellen(spiel.state, ctx, { rueckgaengigId: 'r_g3', akteur: 'helper', jetzt: jetztBei(214) });
    expect(geraet1.ok && geraet2.ok).toBe(true);
    if (!geraet1.ok || !geraet2.ok) {return;}
    expect(geraet2.ereignis.id).toBe(geraet1.ereignis.id);
    const ergebnis = continueLog(spiel.state, [geraet1.ereignis, geraet2.ereignis], ctx);
    expect(ergebnis.results.map((r) => r.status)).toEqual(['accepted', 'duplicate']);
    expect(effectiveScoreFor(ergebnis.state, A)).toBe(effectiveScoreFor(spiel.state, A) + 1);
  });

  it('ein schon wiederhergestelltes Ereignis wird nicht noch einmal angeboten', () => {
    const { spiel, ergebnis } = stelleHer('laeuft', 'r_g3');
    if (!ergebnis.ok) {throw new Error('Aufbau');}
    const danach = anwenden(spiel.state, ergebnis.ereignis);
    expect(wiederherstellen(danach, ctx, { rueckgaengigId: 'r_g3', akteur: 'helper', jetzt: spiel.jetzt })).toEqual({ ok: false, grund: 'schonWiederhergestellt' });
  });

  it('Review PR-601 C5 (bekannter Randfall): zwei Geräte mit verschiedenen Angaben bauen gleiche ID, aber anderen Inhalt; die Engine nimmt das zweite nicht als Wiederholung', () => {
    const basis = [
      anpfiff(regeln()),
      ev('tor', 'GOAL', 60, 1, 60_000, { teamId: A, payload: { playerNumber: 7 } }),
    ];
    const mitAenderung = bauen([...basis, ev('aend', 'AMEND', 70, 1, null, { targetId: 'tor', payload: { playerNumber: 9 } }), ev('rueck', 'RETRACT', 80, 1, null, { targetId: 'tor' })]);
    const ohneAenderung = bauen([...basis, ev('rueck', 'RETRACT', 80, 1, null, { targetId: 'tor' })]);
    const eingabe = { rueckgaengigId: 'rueck', akteur: 'helper' as const, jetzt: jetztBei(90) };
    const eins = wiederherstellen(mitAenderung, ctx, eingabe);
    const zwei = wiederherstellen(ohneAenderung, ctx, eingabe);
    if (!eins.ok || !zwei.ok) {throw new Error('Aufbau');}
    expect(zwei.ereignis.id).toBe(eins.ereignis.id);
    expect(zwei.ereignis.payload).not.toEqual(eins.ereignis.payload);
    const ergebnis = continueLog(mitAenderung, [eins.ereignis, zwei.ereignis], ctx);
    // Die Engine erkennt nur Wiederholungen mit gleichem Inhalt (reduceMatch.ts); bei gleicher ID und anderem Inhalt lehnt sie ab.
    expect(ergebnis.results[1]).toMatchObject({ status: 'rejected', code: 'ID_CONFLICT' });
  });

  describe('Matrix 4d', () => {
    it.each([
      ['Halbzeitpause: Tor gesperrt', 'halbzeitpause', 'r_g3', 'halbzeitpause'],
      ['Halbzeitpause: Foul gesperrt', 'halbzeitpause', 'r_f2', 'halbzeitpause'],
      ['K.-o.-Entscheidung offen: gesperrt', 'entscheidungOffen', 'r_g3', 'entscheidungOffen'],
      ['beendet: Foul gesperrt', 'beendet', 'r_f2', 'beendetKeinNeuerEintrag'],
    ])('%s', (_name, phase, rueckgaengigId, grund) => {
      const spiel = PHASEN[phase]();
      const ergebnis = wiederherstellen(spiel.state, ctx, { rueckgaengigId, akteur: 'leitung', jetzt: spiel.jetzt });
      expect(ergebnis).toEqual({ ok: false, grund });
    });

    it('Halbzeitpause: eine Karte lässt sich wiederherstellen', () => {
      expect(stelleHer('halbzeitpause', 'r_c2').ergebnis.ok).toBe(true);
    });

    it.each(['laeuft', 'pausiert'])('%s: Tor, Foul und Karte gehen', (phase) => {
      for (const id of ['r_g3', 'r_f2', 'r_c2']) {
        expect(stelleHer(phase, id).ergebnis.ok, id).toBe(true);
      }
    });

    it('@AE-075 Zeile „ein Eigentor der regulären Zeit wiederherstellen“: gesperrt, Hinweis „zählt als Verlängerungstor“ (über die Korrektur)', () => {
      expect(stelleHer('verlaengerung', 'r_og').ergebnis).toEqual({ ok: false, grund: 'regulaeresTorInVerlaengerung', zaehltInVerlaengerung: true });
    });

    it('@AE-075 ein Tor der regulären Zeit wiederherstellen: ebenfalls gesperrt, mit Hinweis', () => {
      expect(stelleHer('verlaengerung', 'r_g3').ergebnis).toEqual({ ok: false, grund: 'regulaeresTorInVerlaengerung', zaehltInVerlaengerung: true });
    });

    it('Fixture 72h: der Hinweis stimmt, die Engine zählt dieses Tor tatsächlich als Verlängerungstor', () => {
      const spiel = PHASEN.verlaengerung();
      const probe = anbietenEreignis(spiel.state, { art: 'wiederherstellen', rueckgaengigId: 'r_g3' }, 'helper', spiel.jetzt);
      if ('ok' in probe) {throw new Error('Aufbau');}
      const ergebnis = applyEvent(spiel.state, probe.ereignis, ctx);
      expect(ergebnis.status).toBe('accepted');
      if (ergebnis.status !== 'accepted') {return;}
      expect(ergebnis.state.scores[A].overtime).toBe(spiel.state.scores[A].overtime + 1);
    });

    it('@AE-075 Zeile „ein Tor der Verlängerung wiederherstellen“: geht wie sonst', () => {
      expect(stelleHer('verlaengerung', 'r_ot').ergebnis.ok).toBe(true);
    });

    it('@AE-075 Zeile „ein Foul der regulären Zeit … wiederherstellen“: geht wie sonst', () => {
      expect(stelleHer('verlaengerung', 'r_f2').ergebnis.ok).toBe(true);
    });

    it('@AE-075 Zeile „eine Karte der regulären Zeit … wiederherstellen“: geht wie sonst', () => {
      expect(stelleHer('verlaengerung', 'r_c2').ergebnis.ok).toBe(true);
    });

    it('Pause vor der Verlängerung: der echte Phasengrund', () => {
      expect(stelleHer('pauseVorVerlaengerung', 'r_g3').ergebnis).toEqual({ ok: false, grund: 'pauseVorVerlaengerung' });
    });

    it('Strafstoßschießen: der echte Phasengrund', () => {
      expect(stelleHer('strafstossschiessen', 'r_g3').ergebnis).toEqual({ ok: false, grund: 'strafstossschiessen' });
    });
  });

  it('eine unbekannte ID und ein Ereignis, das kein Rückgängig ist, sind gesperrt, mit Grund', () => {
    expect(stelleHer('laeuft', 'gibt-es-nicht').ergebnis).toEqual({ ok: false, grund: 'unbekanntesZiel' });
    expect(stelleHer('laeuft', 'g1').ergebnis).toEqual({ ok: false, grund: 'unbekanntesZiel' });
  });
});
