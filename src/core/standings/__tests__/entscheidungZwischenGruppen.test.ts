/**
 * Freiwillige Entscheidung um Platz 1 bei mehreren Gruppen ohne Finalrunde (A5-2, Record Endstand:
 * @ET-068, @ET-081, @ET-082; Schutz @ET-067, @ET-064). Erwartungen aus dem Gherkin. Der Weg ist der echte:
 * `StandingDecisionService` → `record_standing_decision` (Attrappe mit Versionslogik) → Endstand.
 */
import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { buildFinalStandingsSnapshot } from '../../services/finishPreparation';
import { computeFinalStandings } from '../finalStandings';
import { completeGroup, decide, placed } from '../finalStandings/__tests__/finalStandingsKit';
import { abgeschlossen, DREIER, freieGruppen, GROUP_B_WIE_NORD, geteilterErster, VIERER, west } from '../finalStandings/__tests__/gruppenOhneFinalrundeKit';
import { H } from '../finalStandings/__tests__/hallencupKit';
import { groupTieView } from '../tieViews';
import { rankTournamentGroup } from '../tournamentTable';
import type { DecisionDraft } from '../decisions';
import { MemoryRepo } from './decisionTestKit';

/** „4:3 für SG Mitte“ zwischen den beiden Gruppenersten. */
const fuerMitte: DecisionDraft = {
  groupId: '', teamIds: [H.mitte, H.nord], order: [H.mitte, H.nord], kind: 'shootout', shootout: { winner: 4, loser: 3 },
};

async function eingetragen(t: Tournament = geteilterErster(), draft: DecisionDraft = fuerMitte) {
  const repo = new MemoryRepo(t);
  const result = await repo.service().decide(repo.tournament.id, draft);
  return { repo, result };
}

const plaetze = (t: Tournament) => placed(computeFinalStandings(t).ranking).slice(0, 3);

/** Ergebnisse von Spielen ändern und die Gruppe A neu abschließen (Korrektur nach dem Wiederöffnen). */
function korrigiert(t: Tournament, scores: Record<string, [number, number]>): Tournament {
  return completeGroup({
    ...t,
    groupCompletions: (t.groupCompletions ?? []).filter((c) => c.groupId !== 'A'),
    matches: t.matches.map((m) => (scores[m.id] === undefined ? m : { ...m, scoreA: scores[m.id][0], scoreB: scores[m.id][1] })),
  }, 'A');
}
const spielId = (t: Tournament, a: string, b: string): string => {
  const found = t.matches.find((m) => m.slotA.kind === 'team' && m.slotA.teamId === a && m.slotB.kind === 'team' && m.slotB.teamId === b);
  if (found === undefined) { throw new Error('Testlage: Spiel fehlt'); }
  return found.id;
};

describe('@ET-068 Ein freiwillig eingetragenes Strafstoßschießen entscheidet Platz 1', () => {
  it('@ET-068 ohne Eintrag teilen beide Platz 1 (@ET-067, Gegenfall)', () => {
    expect(plaetze(geteilterErster())).toEqual([['FC Nord', 1], ['SG Mitte', 1], ['SV Süd', 3]]);
  });

  it('@ET-068 4:3 für SG Mitte: Mitte 1, Nord 2, bester Zweiter 3; fest, der Abschluss speichert genau das', async () => {
    const { repo, result } = await eingetragen();
    expect(result.ok).toBe(true);
    const t = repo.tournament;
    expect(plaetze(t)).toEqual([['SG Mitte', 1], ['FC Nord', 2], ['SV Süd', 3]]);
    expect(computeFinalStandings(t).state).toBe('complete');
    const built = buildFinalStandingsSnapshot(t, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
    expect(built.ok && built.snapshot.ranking).toEqual(computeFinalStandings(t).ranking);
  });

  it('@ET-068 der Verlauf nennt die Person, die Entscheidung trägt die leere Gruppenkennung', async () => {
    const { repo } = await eingetragen();
    expect(repo.tournament.standingDecisions).toEqual([expect.objectContaining({ groupId: '', kind: 'shootout', order: [H.mitte, H.nord] })]);
    expect(repo.tournament.decisionLog).toEqual([expect.objectContaining({ kind: 'standing_decision', actorName: 'Olli' })]);
  });

  it('@ET-068 die Gruppentabellen bleiben unverändert', async () => {
    const vorher = geteilterErster();
    const { repo } = await eingetragen(vorher);
    for (const group of ['A', 'B']) {
      expect(groupTieView(repo.tournament, group)).toEqual(groupTieView(vorher, group));
    }
    const zeile = (t: Tournament) => computeFinalStandings(t).ranking.map((r) => [r.teamName, r.origin, r.tableValues]).sort();
    expect(zeile(repo.tournament)).toEqual(zeile(vorher));
  });

  it('@ET-068 drei gleiche Erste: Reihenfolge mit Grund ergibt 1, 2, 3', async () => {
    const t = abgeschlossen(freieGruppen([
      { group: 'A', size: 4, results: VIERER }, { group: 'B', size: 4, results: VIERER }, { group: 'C', size: 3, results: DREIER },
    ]));
    const erste = computeFinalStandings(t).ranking.slice(0, 3);
    expect(erste.map((r) => r.place)).toEqual([1, 1, 1]);
    const [a, b, c] = erste.map((r) => r.teamId);
    const draft: DecisionDraft = { groupId: '', teamIds: [a, b, c], order: [c, a, b], kind: 'order', reason: 'Strafstoßschießen zu dritt' };

    const ohneGrund = await eingetragen(t, { ...draft, reason: ' ' });
    expect(ohneGrund.result).toEqual({ ok: false, code: 'REASON_REQUIRED' });
    expect(ohneGrund.repo.writes).toBe(0);

    const { repo, result } = await eingetragen(t, draft);
    expect(result.ok).toBe(true);
    expect(computeFinalStandings(repo.tournament).ranking.slice(0, 4).map((r) => [r.teamName, r.place]))
      .toEqual([['C1', 1], ['A1', 2], ['B1', 3], [expect.any(String), 4]]);
  });

  it('@ET-068 zwei Geräte gleichzeitig: die zweite Person bekommt die erste Entscheidung genannt', async () => {
    const { repo } = await eingetragen();
    const second = await repo.service(['zweite']).decide(repo.tournament.id, { ...fuerMitte, order: [H.nord, H.mitte] });
    expect(second).toEqual({ ok: false, code: 'ALREADY_DECIDED', by: 'Olli' });
    expect(plaetze(repo.tournament)[0]).toEqual(['SG Mitte', 1]);
  });

  it.each([
    ['eine Gruppe ist noch nicht abgeschlossen (@ET-064)', (t: Tournament) => ({ ...t, groupCompletions: (t.groupCompletions ?? []).filter((c) => c.groupId !== 'B') }), fuerMitte, 'BLOCK_CHANGED'],
    ['mit Finalrunde', (t: Tournament) => ({ ...t, finalsConfig: { preset: 'top-4' as const } }), fuerMitte, 'BLOCK_CHANGED'],
    ['die Teams teilen Platz 1 nicht', (t: Tournament) => t, { ...fuerMitte, teamIds: [H.mitte, H.sued], order: [H.mitte, H.sued] }, 'BLOCK_CHANGED'],
    ['„Platz teilen“ ist kein Eintrag', (t: Tournament) => t, { ...fuerMitte, kind: 'shared' as const, shootout: undefined }, 'SHARED_PLACE_NOT_ALLOWED'],
  ])('@ET-068 kein Eintrag, wenn %s', async (_name, change, draft, code) => {
    const { repo, result } = await eingetragen(change(geteilterErster()), draft);
    expect(result).toEqual({ ok: false, code });
    expect(repo.writes).toBe(0);
  });
});

describe('@ET-081 Nach einer Korrektur gilt die freiwillige Entscheidung nicht mehr', () => {
  it('@ET-081 Nord gewinnt höher: wieder bestimmen die Ergebnisse die Plätze, der Abschluss bleibt möglich', async () => {
    const { repo } = await eingetragen();
    const t = korrigiert(repo.tournament, { [spielId(repo.tournament, H.nord, H.ost)]: [5, 0] });
    expect(plaetze(t).slice(0, 2)).toEqual([['FC Nord', 1], ['SG Mitte', 2]]);
    expect(computeFinalStandings(t).state).toBe('complete');
  });

  it('@ET-081 andere Ergebnisse, gleiche Werte: beide teilen wieder Platz 1, keine Entscheidung wird verlangt', async () => {
    const { repo } = await eingetragen();
    const t = korrigiert(repo.tournament, {
      [spielId(repo.tournament, H.nord, H.sued)]: [1, 0], [spielId(repo.tournament, H.nord, H.ost)]: [4, 1],
    });
    expect(plaetze(t).slice(0, 2).map(([, place]) => place)).toEqual([1, 1]);
    expect(computeFinalStandings(t).state).toBe('complete');
  });
});

describe('@ET-082 Bis zum Abschluss nimmt Olli die freiwillige Entscheidung zurück', () => {
  it('@ET-082 nach dem Zurücknehmen stehen beide wieder auf Platz 1; erneutes Eintragen geht', async () => {
    const { repo } = await eingetragen();
    const id = repo.tournament.standingDecisions?.[0]?.id ?? '';
    await expect(repo.service().withdraw(repo.tournament.id, id)).resolves.toEqual({ ok: true });
    expect(plaetze(repo.tournament)).toEqual([['FC Nord', 1], ['SG Mitte', 1], ['SV Süd', 3]]);
    expect(repo.tournament.decisionLog?.map((e) => e.kind)).toEqual(['standing_decision', 'standing_withdraw']);
    const again = await repo.service(['neu']).decide(repo.tournament.id, fuerMitte);
    expect(again.ok).toBe(true);
    expect(plaetze(repo.tournament)[0]).toEqual(['SG Mitte', 1]);
  });
});

describe('@ET-092 Die Entscheidung zwischen Gruppen ordnet auch Teams, die sich in ihrer Gruppe Platz 1 teilen', () => {
  /** FC Nord und SV Süd je 7 Punkte, 6:2 Tore und 1:1 gegeneinander; SG Mitte mit denselben Werten. */
  const nordUndSuedGleich = async () => abgeschlossen(await decide({ ...west({
    groupA: [
      ['nord', 'sued', 1, 1], ['nord', 'west', 3, 1], ['nord', 'ost', 2, 0],
      ['sued', 'west', 3, 1], ['sued', 'ost', 2, 0], ['west', 'ost', 1, 0],
    ],
    groupB: GROUP_B_WIE_NORD,
  }), placementsToPlayOut: [] }, { groupId: 'A', teamIds: [H.nord, H.sued], order: [H.nord, H.sued], kind: 'shared' }));

  it('@ET-092 Nord, Mitte, Süd ergibt 1, 2, 3; in Gruppe A teilen sich Nord und Süd weiter Platz 1', async () => {
    const vorher = await nordUndSuedGleich();
    expect(plaetze(vorher)).toEqual([['FC Nord', 1], ['SV Süd', 1], ['SG Mitte', 1]]);
    const order = [H.nord, H.mitte, H.sued];
    const repo = new MemoryRepo(vorher);
    const result = await repo.service(['ordnung']).decide(repo.tournament.id, { groupId: '', teamIds: order, order, kind: 'order', reason: 'Strafstoßschießen zu dritt' });
    expect(result.ok).toBe(true);
    expect(plaetze(repo.tournament)).toEqual([['FC Nord', 1], ['SG Mitte', 2], ['SV Süd', 3]]);
    expect(groupTieView(repo.tournament, 'A')).toEqual(groupTieView(vorher, 'A'));
    expect(repo.tournament.groupCompletions).toEqual(vorher.groupCompletions);
    expect(rankTournamentGroup(repo.tournament, 'A').rows.slice(0, 2).map((r) => [r.team.name, r.place])).toEqual([['FC Nord', 1], ['SV Süd', 1]]);
  });
});
