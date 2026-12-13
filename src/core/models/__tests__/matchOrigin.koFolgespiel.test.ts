/**
 * [Kern] @SL-266 (Review PR #666 H1; Daniel 13.12.: „Ja aber dann muss es einen Weg zurück geben.“): Ist ein Folgespiel eines K.-o.-Spiels – des Siegers ODER
 * des Verlierers – auf einem anderen Feld schon angepfiffen, sperrt das „Spiel fortsetzen“. Hier die reine Regel `folgespielDesSpielsAngepfiffen`; die
 * Beispielzeilen stammen aus dem Szenariogrundriss (Spiel 11 auf Feld 1 abgepfiffen, Spiel 15 / 14 auf Feld 2).
 */
import { describe, expect, it } from 'vitest';
import { folgespielDesSpielsAngepfiffen, type KoFolgeKandidat } from '../matchOrigin';

const SPIEL_11 = '11111111-1111-4111-8111-111111111111';
const SPIEL_14 = '14141414-1414-4141-8141-141414141414';
const SPIEL_15 = '15151515-1515-4151-8151-151515151515';

const sieger = { kind: 'matchResult', matchId: SPIEL_11, role: 'winner' } as const;
const verlierer = { kind: 'matchResult', matchId: SPIEL_11, role: 'loser' } as const;
const gruppe = { kind: 'groupRank', group: 'A', rank: 1 } as const;
const andererSieger = { kind: 'matchResult', matchId: '12121212-1212-4121-8121-121212121212', role: 'winner' } as const;

const finale = (angepfiffen: boolean): KoFolgeKandidat => ({ id: SPIEL_15, field: 2, originA: sieger, originB: andererSieger, angepfiffen });
const platzDrei = (angepfiffen: boolean): KoFolgeKandidat => ({ id: SPIEL_14, field: 2, originA: verlierer, originB: andererSieger, angepfiffen });

describe('[Kern] @SL-266 Folgespiel eines K.-o.-Spiels angepfiffen', () => {
  it('[Kern] @SL-266 Z. 1 Halbfinale, Sieger im Finale 15, Spiel 15 läuft (angepfiffen) → Sperre, Folgespiel 15 auf Feld 2', () => {
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [finale(true)])).toEqual({ matchId: SPIEL_15, field: 2 });
  });

  it('[Kern] @SL-266 Z. 2 (Kern sieht nur „angepfiffen“, ob es schon beendet ist, kennt erst die App-Ebene) Halbfinale, Sieger im Finale 15, Spiel 15 angepfiffen und schon beendet → Sperre', () => {
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [finale(true)])?.matchId).toBe(SPIEL_15);
  });

  it('[Kern] @SL-266 Z. 3 (teilweise: „bietet an“; das Zurückdrehen des Weiterrückens ist PR-11) Halbfinale, Sieger im Finale 15, Spiel 15 noch nicht angepfiffen → keine Sperre', () => {
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [finale(false)])).toBeNull();
  });

  it('[Kern] @SL-266 Z. 4 Halbfinale, Verlierer im Spiel um Platz 3 (Spiel 14), Spiel 14 läuft → Sperre, Folgespiel 14', () => {
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [platzDrei(true)])).toEqual({ matchId: SPIEL_14, field: 2 });
  });

  it('[Kern] @SL-266 Z. 5 (teilweise: „bietet an“; das Zurückdrehen ist PR-11) Halbfinale, Verlierer im Spiel um Platz 3 (Spiel 14), Spiel 14 noch nicht angepfiffen → keine Sperre', () => {
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [platzDrei(false)])).toBeNull();
  });

  it('[Kern] @SL-266 Z. 6 Gruppenspiel (kein Spiel verweist auf sein Ergebnis), Spiel 14 mit anderen Teams läuft → keine Sperre', () => {
    const fremdesSpiel: KoFolgeKandidat = { id: SPIEL_14, field: 2, originA: gruppe, originB: andererSieger, angepfiffen: true };
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [fremdesSpiel])).toBeNull();
  });

  it('Zusatz: das Spiel selbst und ein Spiel ohne Herkunft sperren nie; ist von zwei Folgespielen nur eines angepfiffen, gilt dieses', () => {
    const selbst: KoFolgeKandidat = { id: SPIEL_11, field: 1, originA: sieger, angepfiffen: true };
    const ohneHerkunft: KoFolgeKandidat = { id: '99999999-9999-4999-8999-999999999999', field: 3, angepfiffen: true };
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [selbst, ohneHerkunft])).toBeNull();
    expect(folgespielDesSpielsAngepfiffen(SPIEL_11, [finale(false), platzDrei(true)])?.matchId).toBe(SPIEL_14);
  });
});
