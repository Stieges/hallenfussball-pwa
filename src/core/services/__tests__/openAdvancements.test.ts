/**
 * Offene Festlegungen der Finalrunde (hf-pt8f, PR 4 Teil B): eine Quelle für Taste, Offene Punkte und Abschluss-Liste.
 * Erwartungen aus @TM-062, @TM-231 bis @TM-234, @TM-079, @ET-004 und @ET-006. Das Turnier kommt, wie das Gerät es zeigt.
 */
import { describe, expect, it } from 'vitest';
import { applyEngineOverlay, withAdvancement } from '../../match/client/applyEngineOverlay';
import type { EngineEvent, MatchContext } from '../../match/types';
import { resolveSlot, teamSlot } from '../../models/matchSlot';
import type { Match, Tournament } from '../../../types/tournament';
import {
  ADV, CTX_HF1, CTX_PLATZ5, advancementTournament, engineEvent, fieldsFrom, forfeit, matchById, resultOfHf1,
} from '../../../test/advancementKit';
import { advancementGame, advancementOutcome, openAdvancements } from '../openAdvancements';

const patch = (t: Tournament, id: string, change: Partial<Match>): Tournament =>
  ({ ...t, matches: t.matches.map((m) => (m.id === id ? { ...m, ...change } : m)) });

/** Die Einträge eines Spiels über das Turnier legen (mit Konto: die Festlegung kommt aus der gespeicherten Zeile). */
function shown(t: Tournament, ctx: MatchContext, log: EngineEvent[]): Tournament {
  const fields = withAdvancement(fieldsFrom(ctx, log), matchById(t, ctx.matchId), false);
  return applyEngineOverlay(t, new Map([[ctx.matchId, fields]]));
}

const beide = (ctx: MatchContext, t: Tournament = advancementTournament()): Tournament => shown(t, ctx, [forfeit(ctx, 'both')]);
const ids = (t: Tournament): string[] => openAdvancements(t).map((game) => game.match.id);

const CTX_PLATZ3: MatchContext = { matchId: ADV.platz3, teamAId: ADV.nord, teamBId: ADV.mitte };
const CTX_FINALE: MatchContext = { matchId: ADV.finale, teamAId: ADV.berg, teamBId: ADV.sued };

/** Finale bzw. Spiel um Platz 3 mit den angegebenen Teams besetzt. */
const besetzt = (id: string, a: MatchContext['teamAId'], b: MatchContext['teamBId']): Tournament =>
  patch(advancementTournament(), id, { slotA: teamSlot(a), slotB: teamSlot(b) });

describe('openAdvancements: was ist festzulegen?', () => {
  it('@TM-062: beide Halbfinal-Teams nicht angetreten → Halbfinale 1 ist offen, Aufgabe „Weiterkommen“', () => {
    const [game, ...rest] = openAdvancements(beide(CTX_HF1));
    expect(rest).toEqual([]);
    expect(game).toMatchObject({ task: 'advance', teamIds: [ADV.nord, ADV.berg], canShare: false, decided: false });
    expect(game?.match.id).toBe(ADV.hf1);
    expect(game?.startedFollowUpId).toBeUndefined();
  });

  it('Gegenbeispiel: ohne Wertung und bei nur einem fehlenden Team ist nichts festzulegen', () => {
    expect(ids(advancementTournament())).toEqual([]);
    const eines = shown(advancementTournament(), CTX_HF1, [forfeit(CTX_HF1, 'B', 2, 0)]);
    expect(ids(eines)).toEqual([]);
    expect(advancementGame(eines, ADV.hf1)).toBeUndefined(); // auch nicht zum Ändern
  });

  it('Gegenbeispiel: beide nicht angetreten in der Gruppenphase → kein Weiterkommen', () => {
    const ctx: MatchContext = { matchId: ADV.gruppe, teamAId: ADV.nord, teamBId: ADV.sued };
    const t = beide(ctx);
    expect(ids(t)).toEqual([]);
    expect(advancementGame(t, ADV.gruppe)).toBeUndefined();
  });

  it('@TM-231: nach der Festlegung ist nichts mehr offen; das Spiel bleibt zum Ändern abrufbar', () => {
    const decided = patch(advancementTournament(), ADV.hf1, { advanceTeamId: ADV.berg });
    const t = beide(CTX_HF1, decided);
    expect(ids(t)).toEqual([]);
    expect(advancementGame(t, ADV.hf1)).toMatchObject({ decided: true });
  });

  it('@TM-234: Wertung zurückgenommen → nichts offen; erneut „beide“ → wieder offen', () => {
    const erste = forfeit(CTX_HF1, 'both');
    const zurueck = engineEvent('REOPEN');
    expect(ids(shown(advancementTournament(), CTX_HF1, [erste, zurueck]))).toEqual([]);
    expect(ids(shown(advancementTournament(), CTX_HF1, [erste, zurueck, forfeit(CTX_HF1, 'both')]))).toEqual([ADV.hf1]);
  });

  it('@ET-004: Spiel um Platz 5 ganz ausgefallen → Aufgabe „Plätze“ 5/6, Teilen möglich', () => {
    expect(openAdvancements(beide(CTX_PLATZ5))[0]).toMatchObject({ task: 'places', place: 5, canShare: true });
  });

  it('@ET-004: geteilt festgelegt → nicht mehr offen', () => {
    const t = beide(CTX_PLATZ5, patch(advancementTournament(), ADV.platz5, { advanceShared: true }));
    expect(ids(t)).toEqual([]);
  });

  it('@ET-006: Finale → Plätze 1/2 ohne „Platz teilen“', () => {
    const t = beide(CTX_FINALE, besetzt(ADV.finale, ADV.berg, ADV.sued));
    expect(openAdvancements(t)[0]).toMatchObject({ task: 'places', place: 1, canShare: false });
  });

  it('mehrere offene Spiele stehen in der Reihenfolge der Spielnummern', () => {
    // gespeichert steht das Spiel um Platz 3 (Nr. 13) vor dem um Platz 5 (Nr. 12)
    const t = beide(CTX_PLATZ3, beide(CTX_PLATZ5, besetzt(ADV.platz3, ADV.nord, ADV.mitte)));
    expect(ids(t)).toEqual([ADV.platz5, ADV.platz3]);
  });
});

describe('startedFollowUpId: ein begonnenes Folgespiel (@TM-233, @TM-079)', () => {
  const entschieden = (): Tournament => {
    const t = patch(advancementTournament(), ADV.hf1, { advanceTeamId: ADV.berg });
    return beide(CTX_HF1, patch(t, ADV.finale, { slotA: resolveSlot(resultOfHf1('winner'), ADV.berg) }));
  };

  it('Finale läuft → es wird als Grund genannt', () => {
    const t = patch(entschieden(), ADV.finale, { matchStatus: 'running' });
    expect(advancementGame(t, ADV.hf1)?.startedFollowUpId).toBe(ADV.finale);
  });

  it('auch ein beendetes Spiel um Platz 3 zählt', () => {
    const t = patch(entschieden(), ADV.platz3, { matchStatus: 'finished' });
    expect(advancementGame(t, ADV.hf1)?.startedFollowUpId).toBe(ADV.platz3);
  });

  it('Gegenbeispiel: nicht angepfiffen, oder ein anderes Spiel läuft → frei änderbar', () => {
    expect(advancementGame(entschieden(), ADV.hf1)?.startedFollowUpId).toBeUndefined();
    const anderes = patch(entschieden(), ADV.platz5, { matchStatus: 'running' });
    expect(advancementGame(anderes, ADV.hf1)?.startedFollowUpId).toBeUndefined();
  });
});

describe('je Wahl: nur was ein begonnenes Folgespiel nicht umbesetzen würde (@TM-079, @TM-159, @TM-234)', () => {
  const imPlatz3 = (t: Tournament): Tournament =>
    patch(t, ADV.platz3, { slotA: resolveSlot(resultOfHf1('loser'), ADV.nord), matchStatus: 'running' });
  const imFinale = (t: Tournament, team: typeof ADV.nord): Tournament =>
    patch(t, ADV.finale, { slotA: resolveSlot(resultOfHf1('winner'), team), matchStatus: 'running' });

  it('Spiel um Platz 3 läuft mit FC Nord, nichts festgelegt → offen, nur FC Nord geht nicht', () => {
    const game = advancementGame(imPlatz3(beide(CTX_HF1)), ADV.hf1);
    expect(game?.startedFollowUpId).toBeUndefined();
    expect(game?.blocked).toEqual({ [ADV.nord]: ADV.platz3 });
  });

  it('umgekehrt: Finale läuft mit DJK Berg, Spiel um Platz 3 offen → nur FC Nord geht nicht', () => {
    const game = advancementGame(imFinale(beide(CTX_HF1), ADV.berg), ADV.hf1);
    expect(game?.startedFollowUpId).toBeUndefined();
    expect(game?.blocked).toEqual({ [ADV.nord]: ADV.finale });
  });

  it('Gegenprobe: erlaubt ist keine Wahl mehr → ganz gesperrt', () => {
    // FC Nord steht in beiden begonnenen Spielen: weder „Nord weiter“ (Platz 3) noch „Berg weiter“ (Finale) passt
    const game = advancementGame(imFinale(imPlatz3(beide(CTX_HF1)), ADV.nord), ADV.hf1);
    expect(game?.startedFollowUpId).toBeDefined();
    expect(Object.keys(game?.blocked ?? {}).sort()).toEqual([ADV.nord, ADV.berg].sort());
  });

  it('nichts begonnen → nichts blockiert', () => {
    expect(advancementGame(beide(CTX_HF1), ADV.hf1)?.blocked).toEqual({});
  });
});

describe('advancementOutcome: Folge je Wahl', () => {
  const game = (t: Tournament, id: string) => {
    const found = advancementGame(t, id);
    if (!found) { throw new Error('Testlage: keine Festlegung möglich'); }
    return { t, found };
  };

  it('@TM-231: DJK Berg kommt ins Finale, FC Nord ins Spiel um Platz 3', () => {
    const { t, found } = game(beide(CTX_HF1), ADV.hf1);
    expect(advancementOutcome(t, found, { teamId: ADV.berg })).toEqual({
      kind: 'followUps',
      advancing: { teamId: ADV.berg, matchIds: [ADV.finale] },
      other: { teamId: ADV.nord, matchIds: [ADV.platz3] },
    });
  });

  it('@ET-004: Platzierungsspiel → oberer und unterer Platz, oder beide geteilt', () => {
    const { t, found } = game(beide(CTX_PLATZ5), ADV.platz5);
    expect(advancementOutcome(t, found, { teamId: ADV.ufer })).toEqual({ kind: 'places', first: ADV.ufer, second: ADV.ost, place: 5 });
    expect(advancementOutcome(t, found, { shared: true })).toEqual({ kind: 'shared', place: 5 });
  });

  it('@ET-004: Spiel um Platz 3 → Platz 3', () => {
    const { t, found } = game(beide(CTX_PLATZ3, besetzt(ADV.platz3, ADV.nord, ADV.mitte)), ADV.platz3);
    expect(advancementOutcome(t, found, { teamId: ADV.mitte })).toEqual({ kind: 'places', first: ADV.mitte, second: ADV.nord, place: 3 });
  });
});

describe('@ET-075 ein entferntes Team im Spiel (ältere Turniere): nichts anbieten', () => {
  it('kein Offener Punkt; die Festlegung nennt das entfernte Team', () => {
    const base = advancementTournament();
    const t = beide(CTX_HF1, { ...base, teams: base.teams.map((team) => (team.id === ADV.berg ? { ...team, isRemoved: true } : team)) });
    expect(ids(t)).toEqual([]);
    expect(advancementGame(t, ADV.hf1)?.removedTeamId).toBe(ADV.berg);
  });
});
